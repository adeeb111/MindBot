// @vitest-environment happy-dom
// Moved from ask-steps.test.ts: needs PDFBrick's Learn cards. Runs again inside PDFBrick.
import { it, expect } from 'vitest';
import { withoutLead } from '../src/steps';
import { packDocs } from '../src/packs';
import { appKnows } from '../src/app-knows';
const { respond } = await import('../src/chat');

/* needs the host: PDFBrick's Learn cards (runs again inside PDFBrick) */
it("PDFBrick's own how-to comes back as its Learn card's steps, not the sections around them", async () => {
  expect(withoutLead('explain how to merge PDFs')).toBe('how to merge PDFs');
  for (const q of ['how do I merge pdfs?', 'explain how to merge pdfs']) {
    const r = await respond(q, { docs: async () => [], attached: [], model: false, packs: packDocs, app: appKnows } as never) as { kind: string; steps?: string[] };
    expect(r.kind, q).toBe('steps');
    expect(r.steps!.join(' '), q).toMatch(/Copy pages/);
    expect(r.steps!.join(' '), q).not.toMatch(/src\/tools|Workflow Studio/);
  }
});
