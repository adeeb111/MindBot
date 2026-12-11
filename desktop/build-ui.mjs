// Builds the desktop app's window into dist-ui/: the screen as app.js, and MindBot's stages as chunks beside it
// (chunks/), loaded only when they are first needed, as in the memory benchmark. The chat page's styles and logo go
// beside them. Uses the repo's esbuild (run npm ci in the repo root first).
import { build } from 'esbuild';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'dist-ui');
/* a fresh folder each time, so chunks from an older build never ship */
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
await build({
  entryPoints: { app: join(here, 'ui/main.ts') }, bundle: true, splitting: true, format: 'esm', target: 'es2022', minify: true,
  outdir: out, entryNames: '[name]', chunkNames: 'chunks/[name]-[hash]', logLevel: 'warning',
});
cpSync(join(here, 'ui/index.html'), join(out, 'index.html'));
cpSync(join(here, '../site/logo.svg'), join(out, 'logo.svg'));
writeFileSync(join(out, 'style.css'), readFileSync(join(here, '../site/style.css'), 'utf8') + '\n' + readFileSync(join(here, 'ui/desktop.css'), 'utf8'));
const chunks = readdirSync(join(out, 'chunks')).filter(f => f.endsWith('.js')).length;
console.log(`dist-ui/ ready (app.js and ${chunks} chunks)`);
