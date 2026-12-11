// MindBot's built-in knowledge must load in plain Node, not only under vitest and esbuild. Plain Node needs import
// attributes on JSON (`with: { type: 'json' }`) and file extensions on relative imports; without them general.ts
// failed to load its packages, and because it never throws, askGeneral just answered null in every Node host.
import { it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

it('askGeneral answers in plain node (a fresh process, no vitest, no bundler)', () => {
  const general = JSON.stringify(join(root, 'src/general.ts'));
  const script = `const { askGeneral, background } = await import(${general});
const a = await askGeneral('what is the capital of France?');
const b = await background();
process.stdout.write(JSON.stringify({ text: a && a.text, facts: b.length }));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '--no-warnings', '-e', script], { encoding: 'utf8', timeout: 60_000 });
  expect(r.status, r.stderr).toBe(0);
  const out = JSON.parse(r.stdout) as { text: string | null; facts: number };
  expect(out.text).toMatch(/^Paris is the capital of France\./);
  expect(out.facts).toBeGreaterThan(0);
}, 70_000);

it('every JSON import in src carries the import attribute plain Node needs', () => {
  const walk = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : []; });
  const bad: string[] = [];
  for (const f of walk(join(root, 'src'))) {
    for (const line of readFileSync(f, 'utf8').split('\n')) {
      if (/(?:import\(|from\s+)['"][^'"]+\.json['"]/.test(line) && !/type:\s*['"]json['"]/.test(line)) bad.push(`${f.slice(root.length)}: ${line.trim()}`);
    }
  }
  expect(bad).toEqual([]);
});
