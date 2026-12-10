// Builds the chat page into dist/: MindBot and the page bundled into one app.js, the static files beside it, and
// build.json (this commit, its date, the tests and Academy scores) when they were measured (scripts/score.mjs).
import { build } from 'esbuild';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

mkdirSync('dist', { recursive: true });
await build({ entryPoints: ['site/main.ts'], bundle: true, format: 'esm', target: 'es2022', minify: true, outfile: 'dist/app.js', logLevel: 'warning' });
await build({ entryPoints: ["site/research.ts"], bundle: true, format: "esm", target: "es2022", outfile: "dist/research.js", logLevel: "warning" });
for (const f of ['index.html', 'style.css', 'logo.svg', 'baseline.json', 'research.html', 'research.css']) cpSync(`site/${f}`, `dist/${f}`);
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
const scores = existsSync('dist-scores.json') ? JSON.parse(readFileSync('dist-scores.json', 'utf8')) : {};
writeFileSync('dist/build.json', JSON.stringify({ commit: git('rev-parse', '--short', 'HEAD'), date: git('log', '-1', '--format=%cs'), ...scores }));
console.log('dist/ ready', scores);
