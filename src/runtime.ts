/* One runtime for Ask. chat.ts answers a turn the old way first (your files, what you said, sums, dates, the app).
   When that has nothing, the turn comes here, and each stage below is tried in order until one answers:

     turn ──▶ chat.ts (files, said, calc, app) ──none──▶ runtime.answer()
                                                           ├─ scholar   what the plain sentences of your own
                                                           │            documents say (cited; disagreements shown)
                                                           ├─ procedures the steps of one of the app's procedures,
                                                           │            planned to its goal (told, never run)
                                                           ├─ language  a question in one of the nine grammar packs,
                                                           │            read, answered below, said back in it
                                                           ├─ general   what MindBot knows from its education packages
                                                           ├─ reason    worked out with general rules from that and
                                                           │            what you said
                                                           └─ learned   what the research engine learned, read from
                                                                        the one fact table without starting it

   A stage is a small module in src/stages/ that exports `stage`. It is loaded the first time a turn reaches it, so a
   turn that the old way answers costs nothing here. A stage never throws into the host: one that fails is skipped
   and the next is tried. Stages answer only what they can back with a source, and say where it came from. */
import type { Reply, Sources } from './chat';
import { local } from './space';

/** One turn as a stage sees it: the message (already read to at most 4,000 characters) and the chat's sources. */
export interface Turn { text: string; src: Sources }
/** A stage: answers the turn, or null to let the next stage try. */
export interface Stage { id: string; answer(turn: Turn): Promise<Reply | null> }

/* the research engine's facts are in the fact table: read from its index alone (no module loaded when there are none) */
const learnedKept = () => { try { return /"v2\./.test(local.getItem('facts.index') ?? ''); } catch { return false; } };
/* in order; each is loaded only when a turn reaches it (and, with a third part, only when that says it may answer) */
const STAGES: [string, () => Promise<{ stage: Stage }>, (() => boolean)?][] = [
  ['scholar', () => import('./stages/scholar.ts')],
  ['procedures', () => import('./stages/procedures.ts')],
  ['language', () => import('./stages/language.ts')],
  ['general', () => import('./stages/general.ts')],
  ['reason', () => import('./stages/reason.ts')],
  ['learned', () => import('./stages/learned.ts'), learnedKept],
];

/** The stage ids, in the order they are tried (tests; the "how did you get that" view). */
export const stageIds = () => STAGES.map(([id]) => id);

/** The first stage that answers the turn, with its id, or null when none does. */
export async function answer(turn: Turn): Promise<{ id: string; reply: Reply } | null> {
  for (const [id, load, may] of STAGES) {
    if (may && !may()) continue;
    try {
      const reply = await (await load()).stage.answer(turn);
      if (reply) return { id, reply };
    } catch { /* a stage that fails is skipped */ }
  }
  return null;
}
