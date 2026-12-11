import { writeFileSync } from "node:fs";
export function add(a: number, b: number) { return a + b; }
/** Ignores every signal and writes a heartbeat file so a test can see whether it is still running. */
export function spin(file: string) {
  let n = 0, last = 0;
  for (;;) {
    n++;
    const now = Date.now();
    if (now - last > 20) { writeFileSync(file, String(now)); last = now; }
  }
}
export function hog() {
  const keep: number[][] = [];
  for (;;) keep.push(new Array(1e6).fill(1));
}
/** A host extractor: one fact per line "name owns thing". */
export function extractOwns(text: string) {
  return text.split(/\n/).filter(Boolean).map((line, i) => {
    const [who, , what] = line.trim().split(/\s+/);
    return { id: "l" + i, atom: { relation: "owns", args: [who, what] }, negative: false };
  });
}
/** A host extractor stuck on a hostile document. */
export function extractForever(_text: string) { for (;;) { /* never returns */ } }
