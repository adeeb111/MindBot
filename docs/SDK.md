# MindBot V2 SDK

Apps use one import: `src/sdk/mind.ts`. Version `2.0.0`.

```ts
import { MindBot } from "./src/sdk/mind.ts";
const mind = await MindBot.open(appStore);
```

A full example that runs: `node examples/sdk-quickstart.ts`.

## What's in it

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

## Promises

- The list of names is fixed by `tests/sdk-surface` in `tests/phase5-procedures-mentor-sdk.test.ts`. Removing or
  changing a name means a new major version.
- Everything runs in a browser and in Node. Node-only parts (worker isolation, SQLite, machine sampling) stay in
  `src/developmental/node-runtime.ts`, `isolated.ts` and `node-resources.ts`.
- Calls that may take a while take an `AbortSignal`: `open`, Perception's `ingest`, `study.sleep`,
  `procedures.execute`, `mentor.consult`, and the Cortex's `studyOne`.
- Nothing an app or a document hands in is run as code.

## Not done here

Putting the SDK inside PDFBrick and the other apps has to happen in those repos.
