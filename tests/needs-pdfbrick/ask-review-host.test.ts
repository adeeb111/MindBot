// @vitest-environment happy-dom
// Moved from ask-review.test.ts: needs PDFBrick's workflows (agent.ts). Runs again inside PDFBrick.
import { describe, expect, it } from 'vitest';
import { recall, remember } from '../src/agent';

/* needs the host: PDFBrick's workflows (runs again inside PDFBrick) */
describe('flows you ran before', () => {
  const steps = (last: number) => [{ step: 'pages', params: { last } }];
  it('are offered for the same request only, numbers and words included', () => {
    remember('keep only the first 3 pages', steps(3) as never);
    expect(recall('keep only the first 5 pages')).toBeNull();
    expect(recall('Keep only the first 3 pages!')).not.toBeNull();
    remember('combine these invoices into one PDF, add page numbers and watermark them DRAFT', steps(1) as never);
    expect(recall('combine these invoices into one PDF, add page numbers and watermark them PAID')).toBeNull();
  });
});

