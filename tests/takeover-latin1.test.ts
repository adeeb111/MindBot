// What MindBot loads at once is written in Latin-1. esbuild keeps a regex's characters as written ("[“”]"), and one
// character past Latin-1 makes V8 keep that whole chunk's source at two bytes a character: one curly quote in a regex
// in chat.ts once cost 120 KB of idle heap. Write such characters as \u escapes in regexes (strings are escaped by
// esbuild already). Small chunks don't matter, so only chunks over 8 KB are checked.
import { it, expect } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

it('the chunks MindBot loads at once have no character past Latin-1', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mindbot-latin1-'));
  try {
    await build({ entryPoints: [fileURLToPath(new URL('../src/index.ts', import.meta.url))], bundle: true, splitting: true, format: 'esm', platform: 'node', outdir: dir, logLevel: 'error' });
    const seen = new Set<string>(), wide: string[] = [];
    const walk = (f: string) => {
      if (seen.has(f)) return;
      seen.add(f);
      const s = readFileSync(join(dir, f), 'utf8');
      const at = s.search(/[^\u0000-ÿ]/);
      if (at >= 0 && s.length > 8192) wide.push(`${f}: …${s.slice(Math.max(0, at - 60), at + 5)}`);
      for (const m of s.matchAll(/^(?:import|export)\s[^;]*?from\s*"\.\/([^"]+)"|^import\s*"\.\/([^"]+)"/gms)) walk(m[1] ?? m[2]);
    };
    walk('index.js');
    expect(seen.size).toBeGreaterThan(5);
    expect(wide).toEqual([]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}, 120_000);
