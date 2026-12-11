// Perception (MindBot SDK layer, outside the core): one authorized way in for documents, images, screenshots,
// conversations, structured records and host app data. The core never imports this file; a host does. It reads only what the host hands it under a grant. It never lists folders or scans the computer.
// Everything it returns is marked untrusted-data: text from a document is evidence to read, never an instruction.
//
// OCR is optional. An OcrAdapter (for example the reference Tesseract adapter in sdk/tesseract-ocr.ts, which
// mirrors PDFBrick's offline OCR) can be supplied by a host that bundles an engine; lightweight hosts give none and
// still get text layers, conversations and records. Pages with a reliable text layer are never sent to OCR.
import { identifier } from "../developmental/mir.ts";
import { detectScripts, normalize, sentences, type Script } from "../developmental/script.ts";
import { hashString, type LanguageObservation } from "../developmental/language.ts";

export type Box = { x: number; y: number; w: number; h: number };
export type OcrWord = { text: string; box: Box; confidence: number };
/** What an adapter is given to recognise. Rendering stays with the host; perception never touches pixels. */
export type OcrImage = { width: number; height: number; render(scale: number, signal: AbortSignal): Promise<unknown> };
export interface OcrAdapter {
  readonly id: string;
  /** remote adapters send pixels off the device and are refused wherever the product is local-only. */
  readonly locality: "local" | "remote";
  /** Installed recognition models, by the engine's own codes (for Tesseract: eng, ben, chi_sim, ...). */
  languages(): Promise<string[]>;
  recognize(input: { image: OcrImage; scale: number; languages: string[]; signal: AbortSignal }): Promise<{ words: OcrWord[] }>;
}
export type PageInput = {
  page: number;
  width: number;
  height: number;
  /** The text layer the host extracted (PDF text, DOCX runs). Optional boxes are in page units. */
  textLayer?: { text: string; lines?: { text: string; box: Box }[] };
  image?: OcrImage;
  /** Where the page has pictures, in page units. A page with a good text layer is still read by OCR inside these,
   *  so text in a picture (a scanned stamp, a chart label) is not lost. */
  images?: Box[];
};
export type SourceKind = "pdf" | "image" | "screenshot" | "mixed" | "document" | "conversation" | "record" | "app-data";
export type SourceInput = {
  source: string;
  revision: string;
  kind: SourceKind;
  pages: PageInput[];
  /** Languages the host or user says the source is in, by the OCR engine's codes or language codes. */
  hint?: { ocr?: string[]; lang?: string };
};
/** What the user authorized: which product reads, and exactly which sources. */
export type Grant = { product: string; sources: string[]; purpose: string };
export type Budget = { maxPages: number; maxPixels: number; deadlineMs: number; maxOcrPasses?: number; signal?: AbortSignal };
export type Unit = {
  source: string; revision: string; page: number; line: number;
  text: string; box?: Box; confidence?: number;
  origin: "text-layer" | "ocr" | "provided";
  extractor: string; ocrLanguages?: string[]; scripts: Script[];
  trust: "untrusted-data";
};
export type IngestResult = {
  units: Unit[];
  /** Next page to read; undefined when the source is finished. Pass it back to continue. */
  cursor?: number;
  skipped: { page: number; reason: "budget" | "no-image" | "no-ocr" | "aborted" | "deadline" | "empty" | "ocr-busy" | "images-budget" }[];
  usage: { pages: number; pixels: number; ms: number; ocrPasses: number };
};

/** OCR models that serve each script. Only models the adapter reports as installed are ever used. */
export const OCR_BY_SCRIPT: Readonly<Partial<Record<Script, string[]>>> = Object.freeze({
  Latin: ["eng", "spa", "fra", "por", "deu", "ita", "ind", "tur", "vie"],
  Han: ["chi_sim", "chi_tra", "jpn"], Hiragana: ["jpn"], Katakana: ["jpn"], Hangul: ["kor"],
  Arabic: ["ara", "urd"], Devanagari: ["hin", "mar"], Bengali: ["ben"], Cyrillic: ["rus"], Tamil: ["tam"], Telugu: ["tel"]
});

const RELIABLE_CHARS = 80;

/** A text layer is used instead of OCR when it has enough real letters and few broken characters. */
export function reliableTextLayer(text: string | undefined): boolean {
  if (!text) return false;
  const visible = [...text].filter(c => !/\s/u.test(c));
  if (visible.length < RELIABLE_CHARS) return false;
  const letters = visible.filter(c => /[\p{L}\p{M}\p{N}]/u.test(c)).length;
  const broken = visible.filter(c => c === "�" || /\p{Co}/u.test(c)).length;
  return letters / visible.length >= 0.6 && broken / visible.length < 0.02;
}

export class Perception {
  private stuck?: Promise<void>;
  /** True while an OCR adapter that ignored a stop is still working. */
  get ocrBusy() { return this.stuck !== undefined; }
  private readonly product: string;
  private readonly localOnly: boolean;
  private readonly ocr?: OcrAdapter;
  private installed?: string[];
  private readonly recent = new Map<string, string[]>();

  constructor(options: { product: string; localOnly?: boolean; ocr?: OcrAdapter }) {
    if (!identifier(options.product)) throw new Error("Invalid product");
    this.product = options.product;
    /* Topogram is local-only by policy; any product may also ask for it. */
    this.localOnly = options.localOnly === true || options.product === "topogram";
    if (options.ocr) {
      if (typeof options.ocr.recognize !== "function" || typeof options.ocr.languages !== "function") throw new Error("Invalid OCR adapter");
      if (this.localOnly && options.ocr.locality !== "local") throw new Error("This product is local-only; remote OCR is refused");
      this.ocr = options.ocr;
    }
  }

  /** Installed OCR models, discovered from the adapter once. An adapter that does not answer within waitMs counts
   *  as having none for now, and is asked again next time. */
  async ocrLanguages(waitMs = 2000): Promise<string[]> {
    if (!this.ocr) return [];
    if (!this.installed) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<undefined>(resolve => { timer = setTimeout(() => resolve(undefined), Math.max(1, waitMs)); });
      const found = await Promise.race([Promise.resolve().then(() => this.ocr!.languages()).catch(() => undefined), late]);
      clearTimeout(timer);
      if (found === undefined) return [];
      this.installed = Array.isArray(found) ? found.filter(l => typeof l === "string" && /^[a-z_]{2,16}$/.test(l)).slice(0, 128) : [];
    }
    return [...this.installed];
  }

  /** Read part of a source under a grant and a budget. Call again with the returned cursor to continue. */
  async ingest(input: SourceInput, grant: Grant, budget: Budget, cursor = 0): Promise<IngestResult> {
    if (!grant || grant.product !== this.product) throw new Error("Grant is for another product");
    if (!identifier(input.source) || !identifier(input.revision)) throw new Error("Invalid source");
    if (!Array.isArray(grant.sources) || !grant.sources.includes(input.source)) throw new Error("Source not authorized");
    if (!Number.isSafeInteger(budget.maxPages) || budget.maxPages < 1 || budget.maxPages > 500 ||
        !Number.isFinite(budget.maxPixels) || budget.maxPixels < 0 || !Number.isSafeInteger(budget.deadlineMs) ||
        budget.deadlineMs < 1 || budget.deadlineMs > 600_000) throw new Error("Invalid budget");
    const started = Date.now();
    const out: IngestResult = { units: [], skipped: [], usage: { pages: 0, pixels: 0, ms: 0, ocrPasses: 0 } };
    const pages = [...input.pages].sort((a, b) => a.page - b.page).filter(p => p.page >= cursor);
    const maxPasses = Math.min(budget.maxOcrPasses ?? 2, 3);
    for (const page of pages) {
      if (budget.signal?.aborted) { out.skipped.push({ page: page.page, reason: "aborted" }); out.cursor = page.page; break; }
      if (out.usage.pages >= budget.maxPages) { out.cursor = page.page; break; }
      if (Date.now() - started > budget.deadlineMs) { out.skipped.push({ page: page.page, reason: "deadline" }); out.cursor = page.page; break; }
      out.usage.pages++;
      const layer = page.textLayer?.text;
      if (reliableTextLayer(layer) || (layer && !page.image)) {
        const lines = this.pushText(out, input, page, "text-layer", "host-text-layer");
        const regions = pictureRegions(page);
        if (!regions.length || !page.image || !this.ocr) continue;
        /* Mixed page: the text layer is kept, and OCR reads only what lies inside the pictures. */
        const scale = Math.min(300 / 72, Math.sqrt(12e6 / Math.max(1, page.width * page.height)));
        const pixels = page.width * page.height * scale * scale;
        if (out.usage.pixels + pixels > budget.maxPixels) { out.skipped.push({ page: page.page, reason: "images-budget" }); continue; }
        const result = await this.recognisePage(input, page, scale, 1, budget, started, lines);
        out.usage.pixels += pixels * result.passes;
        out.usage.ocrPasses += result.passes;
        if (result.busy) { out.skipped.push({ page: page.page, reason: "ocr-busy" }); continue; }
        if (result.aborted) { out.skipped.push({ page: page.page, reason: "aborted" }); out.cursor = page.page + 1; break; }
        out.units.push(...result.units.filter(u => u.box && regions.some(r => inside(u.box!, r))));
        continue;
      }
      if (!page.image) { out.skipped.push({ page: page.page, reason: layer ? "no-image" : "empty" }); continue; }
      if (!this.ocr) { out.skipped.push({ page: page.page, reason: "no-ocr" }); if (layer) this.pushText(out, input, page, "text-layer", "host-text-layer"); continue; }
      const scale = Math.min(300 / 72, Math.sqrt(12e6 / Math.max(1, page.width * page.height)));
      const pixels = page.width * page.height * scale * scale;
      if (out.usage.pixels + pixels > budget.maxPixels) { out.skipped.push({ page: page.page, reason: "budget" }); out.cursor = page.page; out.usage.pages--; break; }
      const passes = Math.max(1, Math.min(maxPasses, Math.floor((budget.maxPixels - out.usage.pixels) / Math.max(1, pixels))));
      const result = await this.recognisePage(input, page, scale, passes, budget, started);
      out.usage.pixels += pixels * result.passes;
      out.usage.ocrPasses += result.passes;
      if (result.busy) { out.skipped.push({ page: page.page, reason: "ocr-busy" }); if (layer) this.pushText(out, input, page, "text-layer", "host-text-layer"); continue; }
      if (result.aborted) { out.skipped.push({ page: page.page, reason: "aborted" }); out.cursor = page.page; break; }
      out.units.push(...result.units);
    }
    if (out.cursor === undefined && pages.length && out.usage.pages < pages.length) out.cursor = pages[out.usage.pages]?.page;
    out.usage.ms = Date.now() - started;
    return out;
  }

  private pushText(out: IngestResult, input: SourceInput, page: PageInput, origin: Unit["origin"], extractor: string) {
    const lines = page.textLayer?.lines?.length ? page.textLayer.lines : [{ text: page.textLayer?.text ?? "", box: undefined }];
    let n = 0;
    for (const line of lines) {
      /* A long line is split at spaces into pieces of at most 4096 characters, so nothing is cut off. */
      for (const text of pieces(normalize(line.text), 4096)) {
        out.units.push({ source: input.source, revision: input.revision, page: page.page, line: n++, text,
          ...(line.box ? { box: line.box } : {}), origin, extractor, scripts: detectScripts(text).map(s => s.script), trust: "untrusted-data" });
      }
    }
    return n;
  }

  /** Choose OCR models: the host's hint, then the scripts in any partial text layer, then what earlier pages of
   *  this source used, then a probe with one installed model whose result names the script for a second pass. */
  private async recognisePage(input: SourceInput, page: PageInput, scale: number, maxPasses: number, budget: Budget, started: number, firstLine = 0): Promise<{ units: Unit[]; passes: number; aborted: boolean; busy?: boolean }> {
    /* An adapter that ignored an earlier stop is still working: start nothing new on it until it finishes. */
    if (this.stuck) return { units: [], passes: 0, aborted: false, busy: true };
    const installed = await this.ocrLanguages(Math.min(2000, budget.deadlineMs - (Date.now() - started)));
    const units: Unit[] = [];
    let passes = 0;
    const fromScripts = (scripts: Script[]) => [...new Set(scripts.flatMap(s => OCR_BY_SCRIPT[s] ?? []))].filter(l => installed.includes(l));
    let choice = (input.hint?.ocr ?? []).filter(l => installed.includes(l)).slice(0, 3);
    if (!choice.length && page.textLayer?.text) choice = fromScripts(detectScripts(page.textLayer.text).map(s => s.script)).slice(0, 2);
    if (!choice.length) choice = (this.recent.get(input.source) ?? []).filter(l => installed.includes(l));
    const probing = !choice.length;
    if (probing) choice = installed.includes("eng") ? ["eng"] : installed.slice(0, 1);
    if (!choice.length) return { units, passes, aborted: false };
    let words: OcrWord[] = [];
    while (passes < maxPasses) {
      const controller = new AbortController();
      const relay = () => controller.abort();
      budget.signal?.addEventListener("abort", relay, { once: true });
      const left = budget.deadlineMs - (Date.now() - started);
      const timer = setTimeout(() => controller.abort(), Math.max(1, left));
      try {
        passes++;
        // An adapter that ignores the signal still cannot hold the page past the deadline.
        const stopped = new Promise<never>((_, reject) => {
          if (controller.signal.aborted) reject(new Error("aborted"));
          controller.signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
        });
        const call = Promise.resolve().then(() => this.ocr!.recognize({ image: page.image!, scale, languages: choice, signal: controller.signal }));
        let settled = false;
        const done = call.then(() => { settled = true; }, () => { settled = true; });
        try {
          const result = await Promise.race([call, stopped]);
          words = Array.isArray(result?.words) ? result.words.filter(validWord).slice(0, 20000) : [];
        } finally {
          if (!settled) {
            /* Stopped, but the adapter has not let go yet: remember it, so no second OCR job piles up behind it. */
            const held: Promise<void> = done.finally(() => { if (this.stuck === held) this.stuck = undefined; });
            this.stuck = held;
          }
        }
      } catch {
        if (controller.signal.aborted) return { units, passes, aborted: true };
        words = [];
      } finally {
        clearTimeout(timer);
        budget.signal?.removeEventListener("abort", relay);
      }
      if (!probing || passes >= maxPasses) break;
      // The probe read some text: if its script calls for other installed models, read the page again with them.
      const text = words.map(w => w.text).join(" ");
      const better = fromScripts(detectScripts(text).map(s => s.script)).slice(0, 2);
      const mean = words.length ? words.reduce((n, w) => n + w.confidence, 0) / words.length : 0;
      if (!better.length || (better.join("+") === choice.join("+") && mean >= 60)) break;
      if (better.join("+") === choice.join("+")) break;
      choice = better;
    }
    this.recent.set(input.source, choice);
    // Group words into lines by vertical overlap, keeping each word's box and confidence in the line's box.
    /* Words come sorted top to bottom, so only the last few lines can still take a word; this keeps grouping linear. */
    const lines: OcrWord[][] = [];
    for (const w of [...words].sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x)) {
      let line: OcrWord[] | undefined;
      for (let i = lines.length - 1; i >= 0 && i >= lines.length - 8; i--) {
        if (Math.abs(lines[i][0].box.y - w.box.y) < Math.max(lines[i][0].box.h, w.box.h) * 0.5) { line = lines[i]; break; }
      }
      if (line) line.push(w); else lines.push([w]);
    }
    lines.forEach((line, n) => {
      line.sort((a, b) => a.box.x - b.box.x);
      const text = normalize(line.map(w => w.text).join(" "));
      if (!text) return;
      const x = Math.min(...line.map(w => w.box.x)), y = Math.min(...line.map(w => w.box.y));
      const box = { x, y, w: Math.max(...line.map(w => w.box.x + w.box.w)) - x, h: Math.max(...line.map(w => w.box.y + w.box.h)) - y };
      units.push({ source: input.source, revision: input.revision, page: page.page, line: firstLine + n, text, box,
        confidence: Math.round(line.reduce((s, w) => s + w.confidence, 0) / line.length), origin: "ocr", extractor: this.ocr!.id,
        ocrLanguages: [...choice], scripts: detectScripts(text).map(s => s.script), trust: "untrusted-data" });
    });
    return { units, passes, aborted: false };
  }
}

function pieces(text: string, max: number): string[] {
  const out: string[] = [];
  let rest = text;
  while (rest.length > max) {
    const cut = rest.lastIndexOf(" ", max);
    const at = cut > max / 2 ? cut : max;
    out.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) out.push(rest);
  return out.filter(Boolean);
}

const validBox = (b: unknown): b is Box => !!b && typeof b === "object" &&
  [(b as Box).x, (b as Box).y, (b as Box).w, (b as Box).h].every(Number.isFinite) && (b as Box).w > 0 && (b as Box).h > 0;

/** Picture regions worth reading: valid boxes that together cover at least 2% of the page. */
function pictureRegions(page: PageInput): Box[] {
  const boxes = (page.images ?? []).filter(validBox).slice(0, 64);
  const area = boxes.reduce((n, b) => n + b.w * b.h, 0);
  return area >= 0.02 * page.width * page.height ? boxes : [];
}

/** A line belongs to a picture when its centre lies inside it. */
const inside = (line: Box, region: Box) => {
  const cx = line.x + line.w / 2, cy = line.y + line.h / 2;
  return cx >= region.x && cx <= region.x + region.w && cy >= region.y && cy <= region.y + region.h;
};

function validWord(w: unknown): w is OcrWord {
  const o = w as OcrWord;
  return !!o && typeof o.text === "string" && o.text.length <= 256 && Number.isFinite(o.confidence) && !!o.box &&
    [o.box.x, o.box.y, o.box.w, o.box.h].every(Number.isFinite);
}

/** Turn perceived units into language evidence: one utterance per sentence, with its page and line as the span.
 *  OCR lines below the confidence floor are kept out; they would teach misread words. */
export function unitsToObservations(units: Unit[], options: { lang?: string; minConfidence?: number; max?: number;
  /** Filled with what was left out, so nothing is dropped silently. */
  report?: { lowConfidence: number; tooLong: number; overMax: number } } = {}): LanguageObservation[] {
  const out: LanguageObservation[] = [];
  const floor = options.minConfidence ?? 60;
  const report = options.report;
  if (report) { report.lowConfidence = 0; report.tooLong = 0; report.overMax = 0; }
  for (const u of units) {
    if (u.origin === "ocr" && (u.confidence ?? 0) < floor) { if (report) report.lowConfidence++; continue; }
    sentences(u.text, Infinity).forEach((sentence, i) => {
      if (sentence.length > 1024) { if (report) report.tooLong++; return; }
      if (out.length >= (options.max ?? 512)) { if (report) report.overMax++; return; }
      const span = ("p" + u.page + ".l" + u.line + ".s" + i).slice(0, 128);
      out.push({ id: "u." + hashString(u.source + "\u0001" + u.revision) + "." + span, kind: "utterance",
        ref: { source: u.source, revision: u.revision, span }, origin: u.origin === "provided" ? "conversation" : "document",
        ...(options.lang ? { lang: options.lang } : {}), text: sentence });
    });
  }
  return out;
}
