/* Structured text formats for Perception: CSV, JSON, HTML, Markdown, source code, logs, and tables or slides the host
   has already opened (spreadsheet and slide files are the host's to open). Each reader turns a document into Units
   with a note on where each came from (a heading, a cell, a comment). Nothing is ever run: HTML scripts and styles
   are dropped, JSON goes through JSON.parse only, and code is read for its comments and names, never executed.
   Large documents are read in pieces: pass the cursor back to continue. */
import { detectScripts, normalize } from "../developmental/script.ts";
import type { Unit } from "./perception.ts";

export type Structure =
  | { kind: "heading"; level: number }
  | { kind: "paragraph" }
  | { kind: "row"; table: string; row: number }
  | { kind: "field"; path: string }
  | { kind: "comment"; language: string }
  | { kind: "symbol"; language: string; symbol: string }
  | { kind: "log"; level?: string; time?: string }
  | { kind: "slide"; slide: number; part: "title" | "bullet" | "notes" };
export type StructuredUnit = Unit & { structure: Structure; section?: string };
export type FormatName = "csv" | "json" | "html" | "markdown" | "code" | "log" | "text";
export type FormatInput = { source: string; revision: string; format: FormatName; text: string; name?: string };
export type Piece = { units: StructuredUnit[]; cursor?: number; total: number };

const MAX_TEXT = 8 * 1024 * 1024;

function unit(input: { source: string; revision: string }, line: number, text: string, extractor: string, structure: Structure, section?: string): StructuredUnit {
  const clean = normalize(text).trim();
  return { source: input.source, revision: input.revision, page: 1, line, text: clean, origin: "provided", extractor,
    scripts: detectScripts(clean).map(s => s.script), trust: "untrusted-data", structure, ...(section ? { section } : {}) };
}

/** RFC 4180 CSV with quoted fields. The delimiter is found from the first line (comma, semicolon or tab). */
export function parseCsv(text: string, maxRows = 100000): string[][] {
  const first = text.slice(0, text.indexOf("\n") < 0 ? text.length : text.indexOf("\n"));
  const delimiter = [",", ";", "\t"].map(d => [d, first.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  for (let i = 0; i < text.length && rows.length < maxRows; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === delimiter) { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some(x => x !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some(x => x !== "") && rows.length < maxRows) rows.push(row);
  return rows;
}

/** A table the host opened (a spreadsheet sheet, a CSV). Each row becomes "header: value; header: value". */
export function tableUnits(input: { source: string; revision: string }, table: { name: string; headers: string[]; rows: string[][] }): StructuredUnit[] {
  return table.rows.map((r, i) => unit(input, i + 2,
    r.map((v, j) => v.trim() ? `${(table.headers[j] ?? "column " + (j + 1)).trim()}: ${v.trim()}` : "").filter(Boolean).join("; "),
    "table", { kind: "row", table: table.name, row: i + 2 })).filter(u => u.text);
}

/** Slides the host opened: titles, bullets and speaker notes. */
export function slideUnits(input: { source: string; revision: string }, slides: { title?: string; bullets?: string[]; notes?: string }[]): StructuredUnit[] {
  const out: StructuredUnit[] = [];
  slides.forEach((s, i) => {
    const n = i + 1, title = s.title?.trim();
    if (title) out.push(unit(input, n, title, "slides", { kind: "slide", slide: n, part: "title" }, title));
    for (const b of s.bullets ?? []) if (b.trim()) out.push(unit(input, n, b, "slides", { kind: "slide", slide: n, part: "bullet" }, title));
    if (s.notes?.trim()) out.push(unit(input, n, s.notes, "slides", { kind: "slide", slide: n, part: "notes" }, title));
  });
  return out;
}

function jsonUnits(input: FormatInput): StructuredUnit[] {
  const out: StructuredUnit[] = [];
  const walk = (value: unknown, path: string, depth: number) => {
    if (out.length >= 100000 || depth > 64) return;
    if (Array.isArray(value)) value.forEach((v, i) => walk(v, `${path}[${i}]`, depth + 1));
    else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) walk(v, path ? `${path}.${k}` : k, depth + 1);
    else if (value !== null && value !== undefined && String(value).trim()) out.push(unit(input, out.length + 1, `${path || "value"}: ${String(value)}`, "json", { kind: "field", path: path || "value" }));
  };
  walk(JSON.parse(input.text), "", 0);
  return out;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "-", mdash: "-", hellip: "...", copy: "(c)" };
function decode(text: string) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") { const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ""; }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

function htmlUnits(input: FormatInput): StructuredUnit[] {
  const html = input.text.replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style|noscript|template|svg|iframe|object)\b[\s\S]*?<\/\1\s*>/gi, " ");
  const out: StructuredUnit[] = [];
  const headings: string[] = [];
  let table = 0;
  const strip = (s: string) => decode(s.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
  const block = /<(h[1-6]|p|li|tr|td|th|caption|dt|dd|blockquote|pre|title|table)\b[^>]*>([\s\S]*?)(?=<\/?(?:h[1-6]|p|li|tr|table|dt|dd|blockquote|pre|title|ul|ol|div|section|article|body)\b|$)/gi;
  for (const m of html.matchAll(block)) {
    const tag = m[1].toLowerCase();
    if (tag === "table") { table++; continue; }
    if (tag === "td" || tag === "th") continue;
    const text = tag === "tr" ? [...m[2].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)(?=<t[dh]\b|<\/tr|$)/gi)].map(c => strip(c[1])).filter(Boolean).join(" | ") : strip(m[2]);
    if (!text) continue;
    const section = headings.filter(Boolean).join(" > ") || undefined;
    if (/^h[1-6]$/.test(tag)) {
      const level = Number(tag[1]);
      headings.length = level - 1; headings[level - 1] = text;
      out.push(unit(input, out.length + 1, text, "html", { kind: "heading", level }, section));
    } else if (tag === "tr") out.push(unit(input, out.length + 1, text, "html", { kind: "row", table: "table " + Math.max(1, table), row: out.length + 1 }, section));
    else out.push(unit(input, out.length + 1, text, "html", { kind: "paragraph" }, section));
  }
  return out;
}

function markdownUnits(input: FormatInput): StructuredUnit[] {
  const out: StructuredUnit[] = [];
  const headings: string[] = [];
  let fence = false, paragraph: string[] = [], start = 0, table = 0, header: string[] | null = null, rowNo = 0;
  const section = () => headings.filter(Boolean).join(" > ") || undefined;
  const flush = () => { if (paragraph.length) out.push(unit(input, start, paragraph.join(" "), "markdown", { kind: "paragraph" }, section())); paragraph = []; };
  input.text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trimEnd();
    if (/^\s*(```|~~~)/.test(line)) { flush(); fence = !fence; return; }
    if (fence) return;
    const h = /^(#{1,6})\s+(.*?)\s*#*$/.exec(line);
    if (h) { flush(); header = null; const level = h[1].length; headings.length = level - 1; headings[level - 1] = h[2]; out.push(unit(input, i + 1, h[2], "markdown", { kind: "heading", level }, section())); return; }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      flush();
      const cells = line.trim().slice(1, -1).split("|").map(c => c.trim());
      if (cells.every(c => /^:?-{3,}:?$/.test(c))) return;
      if (!header) { header = cells; table++; rowNo = 1; return; }
      rowNo++;
      const text = cells.map((c, j) => c ? `${header![j] ?? "column " + (j + 1)}: ${c}` : "").filter(Boolean).join("; ");
      if (text) out.push(unit(input, i + 1, text, "markdown", { kind: "row", table: "table " + table, row: rowNo }, section()));
      return;
    }
    header = null;
    if (!line.trim()) { flush(); return; }
    if (!paragraph.length) start = i + 1;
    paragraph.push(line.replace(/^\s*([-*+]|\d+\.)\s+/, "").trim());
    if (/^\s*([-*+]|\d+\.)\s+/.test(line)) flush();
  });
  flush();
  return out;
}

const COMMENT_STYLES: Record<string, { line?: RegExp; block?: RegExp; symbol?: RegExp }> = {
  c: { line: /\/\/(.*)$/gm, block: /\/\*([\s\S]*?)\*\//g, symbol: /\b(?:function|class|interface|struct|enum|fn|func|def|type)\s+([A-Za-z_$][\w$]*)/g },
  python: { line: /(?:^|\s)#(.*)$/gm, block: /("""|''')([\s\S]*?)\1/g, symbol: /^\s*(?:async\s+)?(?:def|class)\s+([A-Za-z_]\w*)/gm },
  shell: { line: /(?:^|\s)#(.*)$/gm, symbol: /^\s*(?:function\s+)?([A-Za-z_][\w-]*)\s*\(\)\s*\{/gm },
  sql: { line: /--(.*)$/gm, block: /\/\*([\s\S]*?)\*\//g, symbol: /\bcreate\s+(?:table|view|function|procedure)\s+([A-Za-z_][\w.]*)/gi },
};
const LANGUAGE_BY_EXTENSION: Record<string, keyof typeof COMMENT_STYLES> = {
  js: "c", mjs: "c", cjs: "c", ts: "c", tsx: "c", jsx: "c", java: "c", cs: "c", c: "c", h: "c", cpp: "c", hpp: "c", go: "c", rs: "c", swift: "c", kt: "c",
  py: "python", rb: "shell", sh: "shell", bash: "shell", ps1: "shell", yaml: "shell", yml: "shell", toml: "shell", sql: "sql",
};

function codeUnits(input: FormatInput): StructuredUnit[] {
  const ext = (input.name ?? "").toLowerCase().split(".").pop() ?? "";
  const language = LANGUAGE_BY_EXTENSION[ext] ?? "c";
  const style = COMMENT_STYLES[language];
  const lineOf = (index: number) => input.text.slice(0, index).split("\n").length;
  const found: { at: number; unit: StructuredUnit }[] = [];
  const add = (at: number, text: string, structure: Structure) => {
    const clean = text.split("\n").map(l => l.replace(/^\s*(\*|#|\/\/)\s?/, "").trim()).filter(Boolean).join(" ");
    if (clean && /\p{L}/u.test(clean)) found.push({ at, unit: unit(input, lineOf(at), clean, "code", structure) });
  };
  const masked = style.block ? input.text.replace(style.block, m => " ".repeat(m.length)) : input.text;
  if (style.block) for (const m of input.text.matchAll(style.block)) add(m.index!, m[m.length - 1], { kind: "comment", language });
  if (style.line) for (const m of masked.matchAll(style.line)) {
    const before = masked.slice(masked.lastIndexOf("\n", m.index!) + 1, m.index!);
    if ((before.match(/["'`]/g)?.length ?? 0) % 2 === 1) continue;
    add(m.index!, m[1], { kind: "comment", language });
  }
  if (style.symbol) for (const m of masked.matchAll(style.symbol)) found.push({ at: m.index!, unit: unit(input, lineOf(m.index!), m[1], "code", { kind: "symbol", language, symbol: m[1] }) });
  return found.sort((a, b) => a.at - b.at).map(f => f.unit);
}

const LOG = /^\s*(?:\[?(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?(?:Z|[+-]\d{2}:?\d{2})?)\]?|([A-Z][a-z]{2} [ \d]\d \d{2}:\d{2}:\d{2}))?\s*\[?(TRACE|DEBUG|INFO|NOTICE|WARN(?:ING)?|ERROR|ERR|FATAL|CRIT(?:ICAL)?)?\]?[:\s-]*(.*)$/;
function logUnits(input: FormatInput): StructuredUnit[] {
  const out: StructuredUnit[] = [];
  input.text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    const m = LOG.exec(line);
    const time = m?.[1] ?? m?.[2], rawLevel = m?.[3];
    const level = rawLevel ? ({ WARNING: "WARN", ERR: "ERROR", CRITICAL: "FATAL", CRIT: "FATAL" } as Record<string, string>)[rawLevel] ?? rawLevel : undefined;
    const message = (m?.[4] ?? line).trim();
    if (!message) return;
    if (/^\s+(at |\.\.\.)/.test(line) && out.length) { out[out.length - 1].text += " " + message; return; }
    out.push(unit(input, i + 1, message, "log", { kind: "log", ...(level ? { level } : {}), ...(time ? { time } : {}) }));
  });
  return out;
}

function textUnits(input: FormatInput): StructuredUnit[] {
  return input.text.split(/\n\s*\n/).map((p, i) => p.trim() ? unit(input, i + 1, p.replace(/\s+/g, " "), "text", { kind: "paragraph" }) : null).filter((u): u is StructuredUnit => !!u);
}

/** Reads a document and returns up to maxUnits units from the cursor on. */
export function readFormat(input: FormatInput, options: { cursor?: number; maxUnits?: number } = {}): Piece {
  if (typeof input.text !== "string" || input.text.length > MAX_TEXT) throw new Error("Document too large or not text");
  const all = input.format === "csv" ? (() => { const rows = parseCsv(input.text); return tableUnits(input, { name: input.name ?? "table", headers: rows[0] ?? [], rows: rows.slice(1) }); })()
    : input.format === "json" ? jsonUnits(input)
    : input.format === "html" ? htmlUnits(input)
    : input.format === "markdown" ? markdownUnits(input)
    : input.format === "code" ? codeUnits(input)
    : input.format === "log" ? logUnits(input)
    : textUnits(input);
  const start = options.cursor ?? 0, max = options.maxUnits ?? 2000;
  const units = all.slice(start, start + max);
  return { units, ...(start + max < all.length ? { cursor: start + max } : {}), total: all.length };
}

/** Picks a format from a file name. Unknown names read as plain text. */
export function formatOf(name: string): FormatName {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (ext === "csv" || ext === "tsv") return "csv";
  if (ext === "json") return "json";
  if (ext === "html" || ext === "htm") return "html";
  if (ext === "md" || ext === "markdown") return "markdown";
  if (ext === "log") return "log";
  if (Object.hasOwn(LANGUAGE_BY_EXTENSION, ext)) return "code";
  return "text";
}
