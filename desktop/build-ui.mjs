// Builds the desktop app's window into dist-ui/: MindBot and the screen bundled into one app.js, the chat page's
// styles and logo beside it. Uses the repo's esbuild (run npm ci in the repo root first).
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'dist-ui');
mkdirSync(out, { recursive: true });
await build({ entryPoints: [join(here, 'ui/main.ts')], bundle: true, format: 'esm', target: 'es2022', minify: true, outfile: join(out, 'app.js'), logLevel: 'warning' });
cpSync(join(here, 'ui/index.html'), join(out, 'index.html'));
cpSync(join(here, '../site/logo.svg'), join(out, 'logo.svg'));
writeFileSync(join(out, 'style.css'), readFileSync(join(here, '../site/style.css'), 'utf8') + '\n' + readFileSync(join(here, 'ui/desktop.css'), 'utf8'));
console.log('dist-ui/ ready');
