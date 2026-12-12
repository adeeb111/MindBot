// Builds the chat page into dist/: MindBot and the page bundled into one app.js, the static files beside it, and
// build.json (this commit, its date, the tests and Academy scores) when they were measured (scripts/score.mjs).
import { build } from 'esbuild';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

mkdirSync('dist', { recursive: true });
await build({ entryPoints: ['site/main.ts'], bundle: true, format: 'esm', target: 'es2022', minify: true, outfile: 'dist/app.js', logLevel: 'warning' });
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
for (const f of ['style.css', 'logo.svg', 'baseline.json']) cpSync(`site/${f}`, `dist/${f}`);
/* the page asks for this build's style.css and app.js, so a browser never mixes a cached stylesheet with new code */
const v = git('rev-parse', '--short', 'HEAD');
writeFileSync('dist/index.html', readFileSync('site/index.html', 'utf8').replace('href="style.css"', `href="style.css?v=${v}"`).replace('src="app.js"', `src="app.js?v=${v}"`));
writeFileSync('dist/research.html', '<!doctype html><html lang="en"><meta charset="utf-8"><title>MindBot</title><meta http-equiv="refresh" content="0; url=./"><a href="./">Open MindBot Chat</a></html>');
const scores = existsSync('dist-scores.json') ? JSON.parse(readFileSync('dist-scores.json', 'utf8')) : {};
writeFileSync('dist/build.json', JSON.stringify({ commit: git('rev-parse', '--short', 'HEAD'), date: git('log', '-1', '--format=%cs'), ...scores }));
console.log('dist/ ready', scores);
