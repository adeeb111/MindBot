/* MindBot: the conversation, memory, understanding and reasoning. An app gives it a host once (setHost), then sends
   each message to respond() with its sources (the person's files, files given with the message, the chat so far). */
export { respond, type Reply, type Sources } from './chat';
export { setHost, host, type Host } from './host';
export type { Doc, Passage } from './find';
