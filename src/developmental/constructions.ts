import type { Atom, Fact, EvidenceRef } from "./v2.ts";

type Construction = { template: string; relation: string; evidence: EvidenceRef[] };
const phrase = /^[a-z][a-z0-9:-]{0,79}(?: [a-z][a-z0-9:-]{0,79}){0,5}$/;
const reserved = /\b(?:no|not|never|maybe|might|possibly|and|or|unless|if)\b/;
const slots = ["{first}", "{second}"];

export function learnConstructions(facts: readonly Fact[], scope: string): Construction[] {
  const groups = new Map<string, { template: string; relation: string; examples: Map<string, EvidenceRef>; excluded: boolean }>();
  for (const fact of facts) {
    if (fact.provenance?.scope !== scope || fact.atom.relation !== "question-example") continue;
    const [text, relation, ...args] = fact.atom.args;
    if (!args.length || args.length > slots.length || new Set(args).size !== args.length ||
        !args.every(arg => arg.length <= 80 && phrase.test(arg) && !reserved.test(arg))) continue;
    const words = text.toLowerCase().trim().replace(/\?$/, "").split(/\s+/);
    if (words.length > 32 || !words.every(word => /^[a-z][a-z0-9:-]*$/.test(word))) continue;
    const marked: string[] = [];
    const aligned = new Set<number>();
    let ambiguous = false;
    for (let i = 0; i < words.length;) {
      const hits = args.flatMap((arg, slot) => {
        const tokens = arg.split(" ");
        return tokens.every((token,j) => token === words[i+j]) ? [{slot,length:tokens.length}] : [];
      });
      if (hits.length > 1) { ambiguous = true; break; }
      if (!hits.length) { marked.push(words[i++]); continue; }
      marked.push(slots[hits[0].slot]);
      aligned.add(hits[0].slot);
      i += hits[0].length;
    }
    const template = marked.join(" ");
    if (ambiguous || aligned.size !== args.length || template.length > 128 || !marked.some(word => !slots.includes(word))) continue;
    const key = JSON.stringify([template,relation]);
    const group = groups.get(key) ?? {template,relation,examples:new Map<string,EvidenceRef>(),excluded:false};
    if (fact.negative) group.excluded = true;
    else group.examples.set(JSON.stringify(args), { source: fact.source, revision: fact.revision, id: fact.id });
    groups.set(key,group);
  }
  return [...groups.values()].filter(group => !group.excluded && group.examples.size >= 3)
    .map(group => ({ template: group.template, relation: group.relation, evidence: [...group.examples.values()] }));
}

export function renderQuestion(template: string, meaning: Atom): string {
  return template.split(" ").map(word => {
    const slot = slots.indexOf(word);
    return slot < 0 ? word : meaning.args[slot] ?? "";
  }).join(" ") + "?";
}

export function matchConstruction(template: string, words: string[], relation: string): Atom[] {
  const pattern = template.trim().toLowerCase().split(/\s+/);
  if (words.length > 32 || pattern.length < 2 || !pattern.includes(slots[0])) return [];
  const results: Atom[] = [];
  let budget = 512;
  function walk(p: number, w: number, args: string[]) {
    if (--budget < 0 || results.length > 1) return;
    if (p === pattern.length) {
      if (w === words.length) results.push({relation,args});
      return;
    }
    const slot = slots.indexOf(pattern[p]);
    if (slot === -1) { if (pattern[p] === words[w]) walk(p+1,w+1,args); return; }
    for (let end = w+1; end <= Math.min(words.length,w+6); end++) {
      const value = words.slice(w,end).join(" ");
      if (value.length > 80 || !phrase.test(value) || reserved.test(value)) break;
      if (args[slot] && args[slot] !== value) continue;
      const bound = [...args];
      bound[slot] = value;
      walk(p+1,end,bound);
    }
  }
  walk(0,0,[]);
  return budget < 0 ? [] : results;
}
