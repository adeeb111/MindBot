/* Stage "general": an answer from MindBot's built-in knowledge (general.ts). It names the package it came from, as a
   source, so "where did that come from?" names it. */
import { session } from '../space';
import { followUp, type Cite, type Reply } from '../chat';
import type { Stage } from '../runtime';

/** The kind of question MindBot's own knowledge answered last, so "and Japan?" after "what is the capital of
 *  France?" is the same question about Japan (this conversation only). */
export const ASKED = 'chat.asked';
const sess = { get: (k: string) => { try { return session.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { session.setItem(k, v); } catch { /* not kept */ } } };

/** A source naming an education package. */
export const pack = (title: string, id = ''): Cite => ({ path: `pack:education:${id || title.toLowerCase().replace(/[^a-z]+/g, '-')}`, name: title, where: 'MindBot\'s built-in knowledge' });

export const stage: Stage = {
  id: 'general',
  async answer({ text, src }) {
    const G = await import('../general.ts');
    let asked = src.prev ? JSON.parse(sess.get(ASKED) ?? 'null') as import('../general').Asked | null : null;
    /* "and Japan?" with nothing kept for this conversation (no session storage, as in Node, or a new page): the kind
       of question is read again from the one before */
    if (!asked && src.prev && /^\s*(?:and|what about|how about)\b/i.test(text)) asked = (await G.askGeneral(src.prev))?.asked ?? null;
    const again = src.prev ? followUp(src.prev, text) : null;
    const hit = await G.askGeneral(text, asked) ?? (again ? await G.askGeneral(again) : null);
    if (!hit) return null;
    src.why?.push(`Nothing in your files or what you said answers this; answered from MindBot's built-in knowledge (${hit.package.title}).`);
    if (src.whole !== false) { if (hit.asked) sess.set(ASKED, JSON.stringify(hit.asked)); else try { session.removeItem(ASKED); } catch { /* not kept */ } }
    let reply = hit.text;
    /* "where is Japan?": one sentence from two facts of the same package, built from their meanings by the grammar
       engine ("Japan is in Asia, and its capital is Tokyo."), each fact still from the package named below */
    if (hit.asked?.rel === 'located-in' && hit.asked.find === 1 && !hit.negative) {
      const [x, y] = hit.atom.args;
      const cap = await G.askGeneral(`what is the capital of ${x.replace(/-/g, ' ')}`);
      if (cap && !cap.negative && cap.package.id === hit.package.id && cap.atom.relation === 'capital-of' && cap.atom.args[1] === x) {
        const { ENGLISH, joinClauses } = await import('../developmental/grammar.ts');
        const nm = (id: string) => ({ word: G.shown(id, true), kind: 'name' as const, number: 'sg' as const });
        const base = { polarity: 'positive', modality: 'asserted', act: 'state', tense: 'present' } as const;
        const said = joinClauses(ENGLISH, { ...base, predicate: { lemma: '', kind: 'place' }, args: { subject: nm(x), location: nm(y) } },
          { ...base, predicate: { lemma: G.shown(cap.atom.args[0], true), kind: 'adjective' }, args: { subject: nm(x) } }, { conj: 'and', comma: true, subject: 'its capital' });
        if (said) reply = `${said} From MindBot's built-in knowledge: ${hit.package.title}.`;
      }
    }
    return { kind: 'answer', text: reply, cites: [pack(hit.package.title, hit.package.id)], from: 'files', fixed: [], state: 'verified', checks: [{ label: 'From MindBot\'s built-in knowledge', ok: true }] } as Reply;
  },
};
