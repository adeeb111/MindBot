/* Requests to do something, read as the app's workflows: given by the host (host.ts). */
import { host, type Context, type Understood } from './host';
export type { Context, Understood };
const NONE: Understood = { steps: [], heard: [], fixed: [], questions: [], notes: [], name: '', followUp: false };
export const understand = async (text: string, ctx: Context = {}): Promise<Understood> => (await host().understand?.(text, ctx)) ?? NONE;
export const labelOf = (id: string) => host().labelOf?.(id) ?? id;
