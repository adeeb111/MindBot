// @vitest-environment happy-dom
// Writes this build's scores for the chat page (scripts/build-site.mjs): runs only when SCORE_OUT names the file.
// The sealed set is only run and counted here, as in sealed.test.ts: never studied.
import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { cases, run } from './academy';
import * as Convo from '../convo/convo';

const out = process.env.SCORE_OUT;
const total = (s: Record<string, number>) => Object.values(s).reduce((a, b) => a + b, 0);

it.skipIf(!out)('scores for the page', async () => {
  const open = await run(cases(1, 'A')), sealed = await run(cases(9001, 'B'));
  const talkOpen = await Convo.run(Convo.cases(1, 'A')), talkSealed = await Convo.run(Convo.cases(7331, 'B'));
  writeFileSync(out!, JSON.stringify({ open: total(open.score), sealed: total(sealed.score), talkOpen: total(talkOpen.score), talkSealed: total(talkSealed.score), talkOf: total(talkSealed.total), tests: Number(process.env.TESTS_PASSED ?? 0) }));
}, 300_000);
