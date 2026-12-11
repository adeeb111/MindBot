/* Conversation over what MindBotV2 knows: reads what kind of turn it is, resolves "it" and "what about" from earlier
   turns, asks which one is meant when a name fits more than one thing, and composes the answer from the query result.
   Every answer is read back with a separate statement reader before it is sent; an answer that doesn't say what the
   query found is not sent. Relation wording comes from the host or a package (no language is built in here). */
import type { Atom, MindBotV2 } from "./v2.ts";

export type Phrase =
  | { kind: "noun"; phrase: string; relation: string }
  | { kind: "verb"; phrase: string; third: string; relation: string };
export type Lexicon = { phrases: Phrase[]; names: Record<string, string[]> };
export type Turn =
  | { intent: "greeting"; text: string }
  | { intent: "answer"; text: string; atom: Atom; state: string }
  | { intent: "list"; text: string; relation: string; items: string[] }
  | { intent: "clarify"; text: string; options: string[] }
  | { intent: "statement"; text: string; atom: Atom; negative: boolean }
  | { intent: "unknown"; text: string; why: string };

const clean = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ").replace(/^(the|a|an) /, "");
const title = (s: string) => s.replace(/(^|[\s-])\p{Ll}/gu, m => m.toUpperCase());

export class Conversation {
  private last?: { relation: string; subject?: string; object?: string; kind: Phrase["kind"] };
  private pending?: { options: string[]; resume: (id: string) => Turn };
  private readonly mind: MindBotV2;
  private readonly lexicon: Lexicon;
  constructor(mind: MindBotV2, lexicon: Lexicon) {
    this.mind = mind; this.lexicon = lexicon;
    if (!lexicon || !Array.isArray(lexicon.phrases) || lexicon.phrases.length > 512) throw new Error("Invalid lexicon");
  }

  private name(id: string) {
    for (const [n, ids] of Object.entries(this.lexicon.names)) if (ids.length === 1 && ids[0] === id) return title(n);
    return title(id.replace(/-/g, " "));
  }
  private entity(text: string): { id: string } | { options: string[] } | null {
    const k = clean(text);
    if (["it", "that", "this", "they", "them", "he", "she"].includes(k)) {
      const id = this.last?.subject ?? this.last?.object;
      return id ? { id } : null;
    }
    const ids = this.lexicon.names[k] ?? (/^[a-z0-9][a-z0-9 -]*$/.test(k) ? [k.replace(/ /g, "-")] : []);
    if (ids.length > 1) return { options: ids };
    return ids.length ? { id: ids[0] } : null;
  }
  private compose(atom: Atom, state: string, phrase: Phrase): string {
    const [s, o] = atom.args.map(a => this.name(a));
    const yes = state === "positive-support", no = state === "negative-support";
    if (phrase.kind === "verb") {
      return yes ? `Yes, ${s} ${phrase.third}.` : no ? `No, ${s} does not ${phrase.phrase}.` : `I don't know whether ${s} ${phrase.third}.`;
    }
    const article = phrase.relation === "member" ? "a" : "the";
    const body = phrase.relation === "member" ? `${article} ${o.toLowerCase()}` : `${article} ${phrase.phrase} ${o}`;
    return yes ? `Yes, ${s} is ${body}.` : no ? `No, ${s} is not ${body}.` : `I don't know whether ${s} is ${body}.`;
  }
  /** The separate reader: reads a composed answer back into an atom and a state, without using compose(). */
  private readBack(text: string): { atom: Atom; state: string } | null {
    const lead = /^(?:(Yes|No), |I don't know whether )(.+?)\.$/.exec(text);
    if (!lead) return null;
    const state = lead[1] === "Yes" ? "positive-support" : lead[1] === "No" ? "negative-support" : "unknown";
    const rest = lead[2];
    for (const p of this.lexicon.phrases) {
      if (p.kind === "verb") {
        const m = new RegExp(`^(.+?) (?:${p.third}|does not ${p.phrase})$`, "i").exec(rest);
        const s = m && this.entity(m[1]);
        if (s && "id" in s) return { atom: { relation: p.relation, args: [s.id] }, state };
      } else {
        const tail = p.relation === "member" ? "(?:a|an) " : `the ${p.phrase} `;
        const m = new RegExp(`^(.+?) is (?:not )?${tail}(.+)$`, "i").exec(rest);
        const s = m && this.entity(m[1]), o = m && this.entity(m[2]);
        if (s && o && "id" in s && "id" in o) return { atom: { relation: p.relation, args: [s.id, o.id] }, state };
      }
    }
    return null;
  }
  private ask(atom: Atom, phrase: Phrase): Turn {
    const state = this.mind.query(atom).state;
    const text = this.compose(atom, state, phrase);
    const back = this.readBack(text);
    if (!back || back.state !== state || JSON.stringify(back.atom) !== JSON.stringify(atom)) {
      return { intent: "unknown", text: "I couldn't put that answer into words I can check.", why: "failed-check" };
    }
    this.last = { relation: atom.relation, subject: atom.args[0], object: atom.args[1], kind: phrase.kind };
    return { intent: "answer", text, atom, state };
  }
  private resolve(parts: string[], go: (ids: string[]) => Turn): Turn {
    const ids: string[] = [];
    for (let i = 0; i < parts.length; i++) {
      const e = this.entity(parts[i]);
      if (!e) return { intent: "unknown", text: `I don't know what "${parts[i].trim()}" refers to.`, why: "unknown-name" };
      if ("options" in e) {
        const fixed = [...ids], rest = parts.slice(i + 1);
        this.pending = { options: e.options, resume: id => this.resolve([...fixed.map(x => x.replace(/-/g, " ")), id.replace(/-/g, " "), ...rest], go) };
        return { intent: "clarify", text: `Which ${clean(parts[i])} do you mean: ${e.options.map(o => this.name(o)).join(" or ")}?`, options: e.options };
      }
      ids.push(e.id);
    }
    return go(ids);
  }

  turn(input: string): Turn {
    const text = input.trim().replace(/\s+/g, " ");
    if (!text || text.length > 300) return { intent: "unknown", text: "Could you say that more briefly?", why: "length" };
    if (this.pending) {
      const pick = clean(text).replace(/ /g, "-");
      const choice = this.pending.options.find(o => o === pick || clean(this.name(o)).replace(/ /g, "-") === pick);
      if (choice) { const p = this.pending; this.pending = undefined; return p.resume(choice); }
      this.pending = undefined;
    }
    if (/^(hi|hello|hey|good (morning|afternoon|evening))\b[!.]?$/i.test(text)) return { intent: "greeting", text: "Hello. What would you like to know?" };
    const about = /^what about (.+?)\?*$/i.exec(text);
    if (about && this.last) {
      const last = this.last, phrase = this.lexicon.phrases.find(p => p.relation === last.relation && p.kind === last.kind)!;
      return this.resolve([about[1]], ([id]) => phrase.kind === "verb" || last.object === undefined
        ? this.ask({ relation: last.relation, args: [id] }, phrase)
        : this.ask({ relation: last.relation, args: [id, last.object] }, phrase));
    }
    for (const p of this.lexicon.phrases) {
      if (p.kind === "verb") {
        const q = new RegExp(`^does (.+?) ${p.phrase}\\?$`, "i").exec(text);
        if (q) return this.resolve([q[1]], ([id]) => this.ask({ relation: p.relation, args: [id] }, p));
        continue;
      }
      const tail = p.relation === "member" ? "(?:a|an)" : `(?:the |a |an )?${p.phrase}`;
      const yesNo = new RegExp(`^is (.+?) ${tail} (.+?)\\?$`, "i").exec(text);
      if (yesNo) return this.resolve([yesNo[1], yesNo[2]], ([s, o]) => this.ask({ relation: p.relation, args: [s, o] }, p));
      const which = new RegExp(`^what is the ${p.phrase} (.+?)\\?$`, "i").exec(text);
      if (which && p.relation !== "member") return this.resolve([which[1]], ([o]) => {
        const items = this.mind.exportSnapshot().facts.filter(f => !f.negative && f.atom.relation === p.relation && f.atom.args[1] === o).map(f => f.atom.args[0]);
        const unique = [...new Set(items)];
        this.last = { relation: p.relation, object: o, subject: unique[0], kind: p.kind };
        if (!unique.length) return { intent: "unknown", text: `I don't know the ${p.phrase} ${this.name(o)}.`, why: "no-fact" };
        return { intent: "list", text: `The ${p.phrase} ${this.name(o)} is ${unique.map(i => this.name(i)).join(" and ")}.`, relation: p.relation, items: unique };
      });
      const statement = new RegExp(`^(.+?) is (not )?${tail} (.+?)\\.?$`, "i").exec(text);
      if (statement) return this.resolve([statement[1], statement[3]], ([s, o]) =>
        ({ intent: "statement", text: "Noted. I haven't stored it; it needs a source first.", atom: { relation: p.relation, args: [s, o] }, negative: !!statement[2] }));
    }
    return { intent: "unknown", text: "I can't read that question yet.", why: "no-shape" };
  }
}
