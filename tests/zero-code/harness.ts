// Runs an exam through MindBot's chat, the way a person would: a fresh memory per subject, a restart (modules reloaded,
// the conversation gone, what is kept until forgotten kept) before the second asking.
import { vi } from 'vitest';
import { run, type Exam } from './exam';

const src = { docs: async () => [], attached: [], model: false } as never;
export const sit = (exam: Exam) => run(exam,
  async () => { localStorage.clear(); sessionStorage.clear(); vi.resetModules(); },
  async () => { sessionStorage.clear(); vi.resetModules(); },
  async q => { const { respond } = await import('../../src/chat'); const r = await respond(q, src) as { text?: string }; return r.text ?? ''; });
