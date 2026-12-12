// @vitest-environment happy-dom
// A development exam from outside the repo, to study: ZERO_CODE_DEV=/path/exam.json prints every failure. Keep it apart
// from the held-out exam (external.test.ts), whose failures are never looked at. Skipped when none is given.
import { it } from 'vitest';
import { readFileSync } from 'node:fs';
import { report, type Exam } from './exam';
import { sit } from './harness';

const path = process.env.ZERO_CODE_DEV;
it.skipIf(!path)('a development exam, failures shown', async () => {
  const rs = await sit(JSON.parse(readFileSync(path!, 'utf8')) as Exam);
  console.log(`Zero-code exam (development)\n${report(rs)}`);
}, 600_000);
