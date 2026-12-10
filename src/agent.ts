/* Proposing a workflow for a request: given by the host (host.ts). */
import { host, type Context, type Understood } from './host';
export const propose = async (text: string, ctx: Context = {}, o: { model?: boolean; ask?: (system: string, user: string, schema: object) => Promise<string | null> } = {}): Promise<Understood & { from: 'memory' | 'model' | 'rules' }> =>
  (await host().propose?.(text, ctx, o)) ?? { steps: [], heard: [], fixed: [], questions: [], notes: [], name: '', followUp: false, from: 'rules' };
