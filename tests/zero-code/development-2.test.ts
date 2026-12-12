// @vitest-environment happy-dom
// The second development exam (development-exam-2.json), written after the first was studied,: written by an agent that never read MindBot's code, then studied to
// find what the reading gets wrong in general. Failures are listed to work on, never by code for one subject. The
// floor may rise, never fall. Its held-out twin is not in this repo (external.test.ts).
import { it, expect } from 'vitest';
import { report, type Exam } from './exam';
import EXAM from './development-exam-2.json';
import { sit } from './harness';

const FLOOR = 17;

it('learns more subjects someone else wrote, from plain sentences', async () => {
  const rs = await sit(EXAM as Exam);
  console.log(`Zero-code exam (development 2)\n${report(rs)}`);
  expect(rs.filter(r => r.kept).length).toBeGreaterThanOrEqual(FLOOR);
}, 300_000);
