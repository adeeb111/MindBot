// @vitest-environment happy-dom
// The zero-code exam, open set: failures are listed to work on (never by code for one subject). The floor may rise,
// never fall.
import { it, expect } from 'vitest';
import { OPEN, report } from './exam';
import { sit } from './harness';

const FLOOR = 45;

it('learns unfamiliar subjects from plain sentences, with no code for them', async () => {
  const rs = await sit(OPEN);
  console.log(`Zero-code exam (open)\n${report(rs)}`);
  expect(rs.filter(r => r.kept).length).toBeGreaterThanOrEqual(FLOOR);
}, 300_000);
