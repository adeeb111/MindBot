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
    return { kind: 'answer', text: hit.text, cites: [pack(hit.package.title, hit.package.id)], from: 'files', fixed: [], state: 'verified', checks: [{ label: 'From MindBot\'s built-in knowledge', ok: true }] } as Reply;
  },
};
