# MindBot SDK

There are two ways in. Ask, the chat inside each app, uses `createMindBot` from `src/index.ts`. The V2 research SDK
in `src/sdk/mind.ts` opens a learning mind on the app's own store.

## Ask: createMindBot

```ts
import { createMindBot } from "./src/index.ts";
const bot = createMindBot({ host, space: "myapp" });
const reply = await bot.respond("what is the rent?", { docs, attached: [], model: false });
```

Each MindBot has its own host and its own namespace. Turns run one at a time across every MindBot on the page.

### Options

| Option | What it does | Example |
| --- | --- | --- |
| `host` | What only the app has (see Host below). Every part is optional. | `{ host: { about: "PDFBrick" } }` |
| `space` | The namespace for everything it keeps. Default `mindbot`. | `{ space: "pdfbrick" }` |
| `research` | The V2 engine for `/study` and, with `conversation: true`, for turns the old path leaves unanswered. | `{ research: { curriculum: "field-guide", conversation: true } }` |
| `indexing` | Limits for indexing the app's files (7 days between full indexes unless set). | `{ indexing: { maxFilesPerPass: 50 } }` |
| `idleMs` | Quiet time before what it built to answer is let go. 5 minutes by default, 0 keeps it. One setting for the page. | `{ idleMs: 120_000 }` |
| `mentor` | Teachers for the mentor desk. Remote teachers are refused unless `allowRemote`. `agreement` is how many must agree (default 1). | `{ mentor: { teachers: [myTeacher], agreement: 2 } }` |
| `lifecycle` | The knowledge lifecycle. A forgotten document is never learned again when the app offers it again; with `relearnChanged: true`, one whose content changed since it was forgotten is (off by default: only `relearn` brings it back). | `{ lifecycle: { relearnChanged: true } }` |
| `folder` | The folder index on disk (`FolderIndex`, below). Questions search it and load only the files that may answer. | `{ folder: new FolderIndex(idbPages()) }` |
| `memory` | The memory governor: ceilings by mode in MB (`BUDGET_MB` unless set); `heap: true` also counts the Node heap grown since the MindBot was made. | `{ memory: { budgets: { normal: 24 } } }` |
| `autoStudy` | Study on its own when idle: after this MindBot's quiet spell plus `afterMs` (5 min), one slice at a time `gapMs` apart (5 s), within the learning ceiling, never during a turn. On unless false. | `{ autoStudy: false }` |

`idleMs` is now per MindBot: each has its own quiet spell, mode and study. What modules share (general knowledge,
word tables) is let go when every MindBot is dormant.

### Methods

| Method | What it does | Example |
| --- | --- | --- |
| `respond(text, src)` | Answers one turn. Never throws: a failure gives a plain "something went wrong" reply. | `await bot.respond("where is Japan?", src)` |
| `feedback(reply, up)` | Your thumbs up or down on a reply, by its text. | `await bot.feedback(reply.text, true)` |
| `undo(reply)` | Takes back what one reply kept (a name, a rule, a remembered line), putting back what was there before. False when it kept nothing. | `await bot.undo(reply)` |
| `mind()` | Everything MindBot keeps about the person, for a Memory screen: facts they stated (with MindBot's own wording), facts about named people and things ("Mia lives in Ottawa"), taught answers, words, notes, storage per part and a map of who and what links to what. Real data only. | `const m = await bot.mind()` |
| `change(c)` | Forgets or corrects one kept thing: `{ forgetFact }`, `{ correctFact: { id, o } }`, `{ forgetTaught }`, `{ forgetWord }`, `{ forgetNote }`. False when it is not kept. Answers change at once. | `await bot.change({ forgetFact: id })` |
| `forget()` | Forgets everything kept in this namespace. | `await bot.forget()` |
| `index(job, { manual? })` | One gentle pass over the files the app offers. Background passes run only when `host.backgroundIndexing` is true. | `await bot.index(job, { manual: true })` |
| `indexing()` | Where indexing stands: last full index, next allowed, today's use, a pause. | `bot.indexing().lastFull` |
| `study({ slices?, sample?, now? })` | Idle study of the curriculum built from the education packages. At most 8 slices a call. Waits while a turn is waiting or `host.busy()` is true. | `await bot.study({ slices: 2 })` |
| `curriculum({ now? })` | Items studied, what is next, what is due, levels per subject, words kept, claims. | `(await bot.curriculum()).next` |
| `forgetSource(path)` | Forgets one document from every store, tombstoned and journalled: a failed delete is retried each turn, and the document is not learned again meanwhile. | `await bot.forgetSource("docs/lease.pdf")` |
| `MindBotV2.useFacts(wrap)` | For an engine the app made: keeps its facts in the MindBot's one fact table from now on (`wrap` is given the engine's store and returns `new FactTableStore(inner, kept)`, from `src/developmental/fact-store.ts`). `createMindBot({ research: { engine } })` does this on first use and moves the facts the engine held into the table once. | `mind.useFacts(inner => new FactTableStore(inner, kept))` |
| `forgetFolder(folder)` | Revokes a folder the app removed: every document under it from every store, and new files under it refused until `relearn(folder)`. | `await bot.forgetFolder("C:/Users/me/Taxes")` |
| `relearn(pathOrFolder)` | Lifts a tombstone, for when the person adds a forgotten document or folder again. | `await bot.relearn("C:/Users/me/Taxes")` |
| `sources()` | Every source in the ledger: live or forgotten, a forget still under way, and "read the first N of M" when a cap cut it. | `bot.sources().filter(s => s.read)` |
| `status()` | Whether the advanced part (research engine) is on, and the error when it could not start; counts of sources. | `bot.status().advanced.error` |
| `memory()` | The governor's view: `{ mode, estimateMB, ceilingMB, shed, sheds }`. Over the ceiling it sheds the folder index's pages, the passage caches, then general knowledge and word tables, and refuses to start study (`waited: 'memory'`). | `bot.memory().estimateMB` |
| `claim({ atom, negative?, source })` | Queues a claim for the mentor desk. It is never answered as fact until enough teachers agree. | `await bot.claim({ atom: { relation: "capital-of", args: ["ottawa", "canada"] }, source: "notes.txt" })` |

Also exported: `respond` (one turn without an instance), `setHost`, `host`, `DEFAULT_INDEX_POLICY`,
`isPlaceholderName`, and the types `Host`, `Status`, `SourceStatus`, `SourceState`, `Reply`, `Sources`, `Doc`, `Passage`, `Item`, `Source`, `Frame`,
`Evidence`, `Gap` and the indexing types.

### The folder index

`src/folder-index.ts` keeps the person's indexed files on disk, not in memory: pieces, a word list paged by first
letter, and postings, in a page store. A question loads the word-list pages its words need, those words' postings,
and the best few files (only the pages of a long file that hold its best pieces), and scores them with the index's
figures for every file, so the passages found are those a search over every file in memory finds.

```ts
import { FolderIndex, idbPages } from "./src/folder-index.ts";   /* browser, desktop WebView */
import { sqlitePages } from "./src/node.ts";                      /* Node */
const folder = new FolderIndex(sqlitePages(join(dataDir, "mindbot.db")));
await folder.add({ path, name, modified, units });   /* or addMany(docs); remove(path), has(path), list() */
const bot = createMindBot({ space: "myapp", folder });
await bot.respond("what is the deposit?", { docs: async () => [], attached: [], model: false });
```

`search(question, k)` gives passages directly; `around(question)` the files a question may be about; `all()` every
file (used for questions about all of them, such as a sum of invoices); `flush()` writes what waits; `shed()` lets
the working set go; `memoryPages()` and `keptPages(store)` are other page stores. A message's `Sources` may also
carry `index` itself.

### Host

All parts are optional; without one, that kind of question is not taken. The newer hooks:

| Hook | What it does | Example |
| --- | --- | --- |
| `busy()` | True while the app is busy. Indexing and study wait. A hook that throws counts as busy. | `busy: () => exporting` |
| `isLocal(path)` | The app's own check that a file is on this device (true), is not (false), or unknown (undefined). Must not open the file. | `isLocal: p => files.onDisk(p)` |
| `backgroundIndexing` | Lets indexing run in the background, still gently. Off unless true. | `backgroundIndexing: true` |
| `procedures()` | The app's procedures, for "how do I …?". Planned to the goal and told, never run from chat. | `procedures: () => [{ title: "export a report", procedure }]` |

The older hooks (`about`, `help`, `aboutApp`, `askApp`, `understand`, `textUnits`, `books`, `calculate`,
`hiddenPages` and others) are listed with comments in `src/host.ts`.

## V2 research SDK

Apps use one import: `src/sdk/mind.ts`. Version `2.0.0`.

```ts
import { MindBot } from "./src/sdk/mind.ts";
const mind = await MindBot.open(appStore);
```

A full example that runs: `node examples/sdk-quickstart.ts`.

### What's in it

| Group | Use it for |
| --- | --- |
| `open`, `memoryStore` | Open a mind on the app's own store |
| `packages` | Install, roll back and remove education packages |
| `perception` | Read PDFs and images (with optional OCR), CSV, JSON, HTML, Markdown, code, logs, tables and slides |
| `reasoning`, `units`, `truth` | Deduction, abduction, analogy, causes, time, units, weighing sources |
| `compiler`, `scholar` | Learn rules from facts; read plain paragraphs across documents |
| `academy`, `study` | Spaced review and levels; study queue, device budgets, sleep |
| `language` | Writing direction, mixed-language text, word endings, idioms |
| `conversation` | Questions and follow-ups over what the mind knows |
| `procedures` | Plan and run host tools with permission and outcome checks |
| `mentor` | Optional teachers with costs, agreement and local-only mode |

### Promises

- The list of names is fixed by `tests/sdk-surface` in `tests/phase5-procedures-mentor-sdk.test.ts`. Removing or
  changing a name means a new major version.
- Everything runs in a browser and in Node. Node-only parts (worker isolation, SQLite, machine sampling) stay in
  `src/developmental/node-runtime.ts`, `isolated.ts` and `node-resources.ts`.
- Calls that may take a while take an `AbortSignal`: `open`, Perception's `ingest`, `study.sleep`,
  `procedures.execute`, `mentor.consult`, and the Cortex's `studyOne`.
- Nothing an app or a document hands in is run as code.

## Not done here

Putting either way in inside PDFBrick and the other apps has to happen in those repos.
