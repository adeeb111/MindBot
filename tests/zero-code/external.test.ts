// @vitest-environment happy-dom
// An exam kept outside this repo, written by someone who has not seen MindBot's code: ZERO_CODE_EXAM=/path/exam.json
// (the shape of Exam in exam.ts). Skipped when none is given. Only its score is printed; what failed stays outside.
import { it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { Exam } from './exam';
import { sit } from './harness';

const path = process.env.ZERO_CODE_EXAM;
it.skipIf(!path)('an exam from outside the repo', async () => {
  const exam = JSON.parse(readFileSync(path!, 'utf8')) as Exam;
  const rs = await sit(exam);
  console.log(`Zero-code exam (external): kept ${rs.filter(r => r.kept).length}/${rs.length}`);
}, 600_000);
