/* The candidate's side of an examination (docs/EXAMINER.md). The examiner starts this in the checkout under test and
   sends one question per line on stdin: { id, prompt, docs: [{ name, text }] }. It answers each with one line on
   stdout: { id, answer }. It never sees how answers are judged. Each question gets a fresh MindBot with no memory.
   src/ is TypeScript that Node cannot strip on its own (it has parameter properties and imports without extensions),
   so it is loaded through esbuild, which is already a dev dependency. */
import { createRequire, registerHooks } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const esbuild: { transformSync(code: string, o: object): { code: string } } = require("esbuild");
const src = fileURLToPath(new URL("../src/", import.meta.url));

registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && context.parentURL?.startsWith("file:") && !/\.(m?[jt]s|json)$/.test(specifier)) {
      for (const tail of [".ts", "/index.ts"]) {
        const url = new URL(specifier + tail, context.parentURL);
        if (existsSync(fileURLToPath(url))) return next(url.href, context);
      }
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.startsWith("file:") && url.endsWith(".json")) return next(url, { ...context, importAttributes: { type: "json" } });
    if (url.startsWith("file:") && url.endsWith(".ts") && fileURLToPath(url).startsWith(src)) {
      const code = esbuild.transformSync(readFileSync(fileURLToPath(url), "utf8"), { loader: "ts", format: "esm", sourcefile: url }).code;
      return { format: "module", source: code, shortCircuit: true };
    }
    return next(url, context);
  }
});

/* MindBot keeps things through localStorage and sessionStorage; here they live in memory and end with the process */
function memory(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); },
    clear: () => m.clear(), key: i => [...m.keys()][i] ?? null, get length() { return m.size; }
  };
}
const g = globalThis as { localStorage?: Storage; sessionStorage?: Storage };
g.localStorage ??= memory();
g.sessionStorage ??= memory();

/* stdout carries answers only: anything MindBot logs goes to stderr */
console.log = console.info = console.debug = (...args: unknown[]) => console.error(...args);

const { createMindBot } = await import(pathToFileURL(src + "index.ts").href) as typeof import("../src/index.ts");

let n = 0;
for await (const line of createInterface({ input: process.stdin })) {
  if (!line.trim()) continue;
  const q = JSON.parse(line) as { id: string; prompt: string; docs: { name: string; text: string }[] };
  const docs = (q.docs ?? []).map((d, i) => ({ path: `exam/${i}/${d.name}`, name: d.name, units: [{ where: "text", text: d.text }] }));
  let answer = "";
  try {
    const bot = createMindBot({ space: `exam-${++n}` });
    const reply = await bot.respond(q.prompt, { docs: async () => docs, attached: [], model: false });
    answer = typeof (reply as { text?: unknown }).text === "string" ? (reply as { text: string }).text : "";
  } catch (e) {
    process.stderr.write(`question ${q.id}: ${e instanceof Error ? e.message : String(e)}\n`);
  }
  process.stdout.write(JSON.stringify({ id: q.id, answer }) + "\n");
}
