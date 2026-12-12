// @vitest-environment happy-dom
// The development exam (development-exam.json): written by an agent that never read MindBot's code, then studied to
// find what the reading gets wrong in general. Failures are listed to work on, never by code for one subject. The
// floor may rise, never fall. Its held-out twin is not in this repo (external.test.ts).
import { it, expect } from 'vitest';
import { report, type Exam } from './exam';
import EXAM from './development-exam.json';
import { sit } from './harness';

const FLOOR = 33;

it('learns subjects someone else wrote, from plain sentences', async () => {
  const rs = await sit(EXAM as Exam);
  console.log(`Zero-code exam (development)\n${report(rs)}`);
  expect(rs.filter(r => r.kept).length).toBeGreaterThanOrEqual(FLOOR);
}, 300_000);
