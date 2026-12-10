/* Questions about spreadsheets: given by the host (host.ts). */
import { host, type AskBook, type BookReply } from './host';
export type { AskBook, BookReply };
export const isBook = (name: string) => host().books?.isBook(name) ?? false;
export const readBook = (name: string, bytes: Uint8Array) => host().books?.readBook(name, bytes) ?? [];
export const askBooks = async (q: string, books: AskBook[], o: { now?: Date | number; ask?: unknown; note: (s: string) => void }) => (await host().books?.askBooks(q, books, o)) ?? null;
