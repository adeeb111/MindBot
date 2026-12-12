/* The host: what the app MindBot runs inside gives it. MindBot itself is the conversation, memory, understanding and
   reasoning; the host gives it what only the app has (its own description, its tools and workflows, reading its file
   formats, a spreadsheet engine). Every part is optional: without it, that kind of question is simply not taken.
   An app calls setHost() once at start (PDFBrick: src/mindbot-host.ts when MindBot is brought back). */
import type { Doc, Passage } from './find';
import type { Meaning } from './meaning';

/** A step of a workflow the app can run (PDFBrick: a brick and its settings). */
export interface WorkStep { step: string; [k: string]: unknown }
/** A kind of file the app knows (PDFBrick: pdf, image, docx…). */
export type Kind = string;
/** What the app knows about itself: its help pages, code, commands and packages. */
export interface Knows { docs: { file: string; name: string; parts: [string, string][] }[]; code: unknown[]; commands: [string, string][]; packages: string[] }
export interface Said { text: string; cites: Passage[]; /** a list or a fact of the app's own: not for a model to word again */ plain?: boolean }
export interface Context { kinds?: Partial<Record<Kind, number>>; last?: WorkStep[]; lessons?: { word: string; brick: string }[] }
export interface Understood { steps: WorkStep[]; heard: { said: string; brick: string }[]; fixed: { said: string; word: string }[]; questions: string[]; notes: string[]; name: string; followUp: boolean }
export interface AskBook { name: string; path?: string; modified?: number; sheets: unknown[]; at?: number }
export interface BookReply { kind: 'book'; book: string; path?: string; ver?: number; sheet?: string; title: string; value?: string; formula?: string; rows?: [string, string][]; of?: number; notes: string[]; from: 'files' | 'model' }
export type Hidden = 'invisible' | 'white';
/** A procedure of the app's, as "how do I …?" may answer it (developmental/plan.ts). It is only planned and told,
 *  never run from chat. */
export interface HowTo {
  /** what it does, in the app's words ("export a report"): matched against the question */
  title: string;
  /** a developmental/plan.ts Procedure; checked before it is used, and skipped when it isn't valid */
  procedure: unknown;
  /** what holds at the end; without it, what its last step changes */
  goal?: { fact: string; holds: boolean }[];
  /** what holds at the start */
  start?: string[];
  /** each step's plain words, by step id; without one, the step's tool is named */
  labels?: Record<string, string>;
}

/** What MindBot asks a teacher for, about something it was asked to study: an explanation, examples, exceptions,
 *  counterexamples, or the answer to a question it couldn't answer. `known`: what it was taught about it already. */
export interface TeachRequest { want: 'explain' | 'examples' | 'exceptions' | 'counterexamples' | 'answer'; about: string; question?: string; known: string[] }
/** A teacher (an MCP server, a model, a person, a book): any of them can be asked for anything, and its answer is plain
 *  sentences. Nothing a teacher says is kept until enough of them agree and it passes MindBot's own check (lessons.ts). */
export interface Teacher { name: string; ask(req: TeachRequest, signal: AbortSignal): Promise<string> }

export interface Host {
  /** The app's thread was held 3 s or more while MindBot was working (pace.ts): for a line in the app's hang.log. */
  onHang?(h: { lateMs: number; doing: string; at: number }): void;
  /** Stop reading a folder ("forget Downloads"): the app removes it from the folders it reads. */
  dropFolder?(folder: string): void | Promise<void>;
  /** teachers to study with ("study Tambers"); none: it learns only from you */
  teachers?: Teacher[];
  /** what it says when asked what it is ("what's this", "what can you do") */
  about?: string;
  /** false: nothing of the conversation itself is kept between visits (what you tell it to keep still is); the
   *  default keeps a masked record for 30 days, so it can pick up where you left off */
  keepConversation?: boolean;
  /** what it says when asked what it can do ("what can you do", "help") */
  help?: string;
  /** the name of the app's screen that lists what you told it to keep ("Memory"); without one, replies say how to
   *  take things back by talking instead */
  memory?: string;
  /** the app's own knowledge: is this question about the app, and its answer */
  aboutApp?(q: string): boolean;
  askApp?(q: string, k: Knows, extra: Doc[], m?: Meaning | null): Promise<Said | null>;
  /** questions about the app's source code, and the system text a model gets for them */
  aboutCode?(q: string): boolean;
  devSystem?: string;
  /** a request to do something, read as a workflow of the app's steps */
  understand?(text: string, ctx: Context): Promise<Understood>;
  propose?(text: string, ctx: Context, o: { model?: boolean; ask?: (system: string, user: string, schema: object) => Promise<string | null> }): Promise<Understood & { from: 'memory' | 'model' | 'rules' }>;
  labelOf?(id: string): string;
  findTools?(q: string): { id: string; [k: string]: unknown }[];
  /** reading files the app knows into text units */
  textUnits?(name: string, bytes: Uint8Array): { where: string; page?: number; text: string }[];
  /** spreadsheets: workbooks and questions about them */
  books?: { isBook(name: string): boolean; readBook(name: string, bytes: Uint8Array): unknown[]; askBooks(q: string, books: AskBook[], o: { now?: Date | number; ask?: unknown; note: (s: string) => void }): Promise<BookReply | null> };
  /** a spreadsheet formula worked out exactly ("=SUM(3,4)" → "7"), or null */
  calculate?(formula: string): string | null;
  /** the meaning model's files (tokenizer.json, model.safetensors), when the app ships them */
  meaningFile?(name: string): Promise<ArrayBuffer>;
  /** pages of a PDF with text a reader may not see */
  hiddenPages?(bytes: Uint8Array, pages: number[]): Promise<Map<number, Hidden>>;
  /** MindBot is a side feature: true while the app is busy (a long job, a large file open, the person working), and
   *  indexing stops and waits. A hook that throws counts as busy. */
  busy?(): boolean;
  /** The app's own check that a file's data is on this device (true), is not (false: a cloud-only placeholder, a
   *  network file), or is unknown (undefined). It must not open the file. Without it, MindBot uses what the listing
   *  says, and skips a file when unsure (developmental/restraint.ts). */
  isLocal?(path: string): boolean | undefined;
  /** The app's procedures, for "how do I …?" and "what are the steps to …?" (planned to the goal and told, never
   *  run from chat). */
  procedures?(): HowTo[];
  /** Lets indexing run in the background (still gently and rarely). Off unless true: without it, MindBot indexes
   *  only when the app asks for a manual pass. */
  backgroundIndexing?: boolean;
  /** The machine MindBot runs on, as the app can see it (os/env.ts Machine without `from`): memory in all and free,
   *  CPUs, the OS, the busiest processes. Used to hold back when the machine is short of memory, and to answer "how
   *  much memory do I have?" and "what is using my memory?". Without it, what Node or the browser lets it see. */
  environment?(): Promise<Omit<import('./os/env').Machine, 'from'> | null> | Omit<import('./os/env').Machine, 'from'> | null;
}

let current: Host = {};
export const setHost = (h: Host) => { current = h; };
export const host = () => current;
