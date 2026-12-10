/* The app's own knowledge, given by the host (host.ts). */
import { host, type Knows, type Said } from './host';
import type { Doc } from './find';
import type { Meaning } from './meaning';
export type { Knows, Said };
export const aboutApp = (q: string) => host().aboutApp?.(q) ?? false;
export const askApp = async (q: string, k: Knows, extra: Doc[] = [], m?: Meaning | null): Promise<Said | null> => (await host().askApp?.(q, k, extra, m)) ?? null;
