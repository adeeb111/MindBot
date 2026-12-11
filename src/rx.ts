/* Regular expressions built from pieces (a name pattern, a list of verbs), compiled once instead of on every turn. Only
   for expressions without the g or y flag, which keep no state between uses and so can be shared. The set is small
   and bounded: it starts again when full. */
import { onIdle } from './idle.ts';
const kept = new Map<string, RegExp>();
/* a quiet spell lets them go (idle.ts) */
onIdle(() => { kept.clear(); });
const MAX = 256;
/** `new RegExp(source, flags)`, made once for each source and flags. */
export function rx(source: string, flags = ''): RegExp {
  if (/[gy]/.test(flags)) return new RegExp(source, flags);
  const k = `${flags}/${source}`;
  let r = kept.get(k);
  if (!r) { if (kept.size >= MAX) kept.clear(); r = new RegExp(source, flags); kept.set(k, r); }
  return r;
}
