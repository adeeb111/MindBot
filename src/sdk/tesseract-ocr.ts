// Reference OCR adapter for MindBot's Perception, for hosts that already bundle tesseract.js (PDFBrick does).
// It sits in the SDK layer, not the core, and imports no engine itself: the host passes in the tesseract.js it already
// bundles, so MindBot never depends on an OCR engine and lightweight hosts leave it out.
//
// The settings follow PDFBrick's offline OCR (src/tools/optimize/ocr.ts in PDFBrick): local worker, core and
// language files served by the host, no cache, no network fetch, word boxes scaled back to page units and words
// below a confidence floor dropped. tesseract.js and its tessdata models are Apache-2.0; PDFBrick is Apache-2.0.
// This file contains no code copied from either. It is untested in MindBot's suite, because the suite does not
// install tesseract.js; it is exercised in a host that ships the engine.
import type { OcrAdapter, OcrImage, OcrWord } from "./perception.ts";

type Worker = {
  recognize(image: unknown, options: Record<string, unknown>, output: Record<string, unknown>): Promise<{ data: { blocks?: Block[] } }>;
  terminate(): Promise<unknown>;
};
type Block = { paragraphs?: { lines?: { words?: { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } }[] }[] }[] };
type Tesseract = { createWorker(langs: string[], oem: number, options: Record<string, unknown>): Promise<Worker> };

export function tesseractAdapter(options: {
  /** The host's own import of tesseract.js, so MindBot adds no dependency. */
  engine: Tesseract;
  /** Where the host serves worker.min.js, the wasm core and *.traineddata.gz files, all on the device. */
  base: string;
  /** Model codes the host ships, for example PDFBrick's 21 (eng, chi_sim, ..., ita). */
  installed: string[];
  minConfidence?: number;
}): OcrAdapter {
  const floor = options.minConfidence ?? 30;
  return {
    id: "tesseract.js",
    locality: "local",
    async languages() { return [...options.installed]; },
    async recognize({ image, scale, languages, signal }: { image: OcrImage; scale: number; languages: string[]; signal: AbortSignal }) {
      const langs = languages.filter(l => options.installed.includes(l));
      if (!langs.length) return { words: [] };
      const worker = await options.engine.createWorker(langs, 1, {
        workerPath: options.base + "worker.min.js", corePath: options.base, langPath: options.base,
        gzip: true, workerBlobURL: false, cacheMethod: "none"
      });
      const stop = () => { void worker.terminate(); };
      signal.addEventListener("abort", stop, { once: true });
      try {
        /* A stop that came while the worker was starting would never fire again, so check it here. */
        signal.throwIfAborted();
        const canvas = await image.render(scale, signal);
        signal.throwIfAborted();
        const { data } = await worker.recognize(canvas, {}, { blocks: true });
        const words: OcrWord[] = [];
        for (const block of data.blocks ?? []) for (const p of block.paragraphs ?? []) for (const line of p.lines ?? []) for (const w of line.words ?? []) {
          if (w.confidence < floor || !w.text.trim()) continue;
          words.push({ text: w.text, confidence: w.confidence,
            box: { x: w.bbox.x0 / scale, y: w.bbox.y0 / scale, w: (w.bbox.x1 - w.bbox.x0) / scale, h: (w.bbox.y1 - w.bbox.y0) / scale } });
        }
        return { words };
      } finally {
        signal.removeEventListener("abort", stop);
        await worker.terminate().catch(() => undefined);
      }
    }
  };
}
