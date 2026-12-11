// The desktop window's build (desktop/build-ui.mjs) keeps MindBot's stages as separate chunks, every chunk is reached
// by a relative path that exists, and the window's script policy allows them.
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const desktop = join(dirname(fileURLToPath(import.meta.url)), '../desktop');
const out = join(desktop, 'dist-ui');

describe('desktop build', () => {
  it('splits the engine into chunks the window can load', () => {
    const said = execFileSync(process.execPath, [join(desktop, 'build-ui.mjs')], { encoding: 'utf8', timeout: 120000 });
    expect(said).toContain('dist-ui/ ready');
    const chunks = readdirSync(join(out, 'chunks')).filter(f => f.endsWith('.js'));
    expect(chunks.length).toBeGreaterThan(5);
    const app = readFileSync(join(out, 'app.js'), 'utf8');
    /* the stages loaded later are not in the first script */
    expect(app).toMatch(/import\("\.\/chunks\/[^"]+\.js"\)/);
    for (const file of ['app.js', ...chunks.map(c => `chunks/${c}`)]) {
      const code = readFileSync(join(out, file), 'utf8');
      for (const m of code.matchAll(/(?:from\s*|import\s*\(\s*|import\s*)"(\.{1,2}\/[^"]+)"/g)) {
        expect(m[1].startsWith('./') || m[1].startsWith('../')).toBe(true);
        expect(existsSync(join(dirname(join(out, file)), m[1]))).toBe(true);
      }
    }
    expect(readFileSync(join(out, 'index.html'), 'utf8')).toContain('<script type="module" src="app.js">');
    const csp = JSON.parse(readFileSync(join(desktop, 'src-tauri/tauri.conf.json'), 'utf8')).app.security.csp as string;
    expect(csp).toMatch(/script-src 'self'/);
  });
});
