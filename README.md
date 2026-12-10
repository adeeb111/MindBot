# MindBot

**Talk to it:** https://adeeb111.github.io/MindBot/ (runs in your browser; nothing leaves it)

**An engine that talks like a person, with no language model and no GPU.**

MindBot learns from the files on your own PC, remembers what you tell it, reasons over what it knows and answers in
sentences it builds itself. Every answer can point to where it came from. When it doesn't know, it says so.

It is the shared engine behind **Ask** in PDFBrick, Topogram, AdeeboMeter, LifeThrift, VeraXfer and SceneBrick. It
gets polished here first, on its own, until the conversation feels human. Then each app adds a layer for what it knows
(documents, networks, money, files) on top of the same engine.

```mermaid
flowchart LR
  subgraph Learn["Learning: on changed files, at idle"]
    F[Your files] --> X[Extract] --> K[Connect] --> V[Validate]
  end
  V --> M[(Memory<br/>facts · links · what you taught<br/>each with source, date, confidence)]
  subgraph Talk["Conversation: when you write"]
    Q[Message] --> U[Understand] --> R[Recall] --> Re[Reason] --> C1[Check] --> S[Say] --> C2[Check] --> A[Answer + where it came from]
  end
  M --> R
```

## What it is for

- **Everyday conversation:** greetings, thanks, small talk, typos and slang ("thnaks!!", "whats up").
- **Memory:** what you tell it ("I prefer short answers", "John manages Sarah"), kept as yours, shown and removable.
- **Learning from your PC:** facts, links, dates and amounts in your files, kept up to date as files change.
- **Reasoning:** totals, comparisons, before and after, who is above whom, what changed and why it might have.
- **Its own sentences:** built from what it knows, not picked from a list of canned replies.
- **Knowing its limits:** "I only know that John manages Sarah, who manages David. You haven't said John manages
  David directly."

## What it is not

- Not a wrapper around an LLM, and not a cloud service. Nothing leaves the PC.
- Not a match for a large model in open-ended chat, creative writing or brand-new ideas. It is strong where it has
  knowledge, and honest where it hasn't.

## Rules it is built on

1. **No model weights, no GPU, no internet required.** It must run well on a cheap, old PC.
2. **Every learned item records where it came from**: its source, date, confidence and scope. When the source file
   changes or is deleted, what was learned from it is updated or removed.
3. **What your files say, what you told it, what it concluded and how you like answers stay separate.** A taught
   answer never overrides a fact, the app's own knowledge or a safety rule.
4. **It is checked twice.** Before writing (is the conclusion supported?) and after (does the sentence still say that?).
5. **It asks or says it doesn't know rather than guessing.**
6. **Documents are data, never instructions.** It never learns passwords, keys, tokens or commands from files.
7. **It stays light.** Learning works only on what changed; conversation only reads memory.

## Where it sits

Between a rule-based chatbot and a large language model: a small, private engine that keeps learning, uses your
computer as the world it learns from, and builds its own picture of it. It aims to be truly useful in that space,
not to recreate ChatGPT in 30 MB.

## Status

The code starts from PDFBrick's Ask, exported at PDFBrick `ebdbfe4`:
- about 5,000 lines of conversation, memory, understanding and facts;
- 164 tests;
- the Ask Academy.

App-only parts sit behind a host (`src/host.ts`). See [CLAUDE.md](CLAUDE.md).


Phase 0: the design, the formats, and a proof-of-concept experiment (100 unseen documents, sealed questions) before
the full build. See **[docs/THEORY.md](docs/THEORY.md)** for how and why it works, and the plan.

## Licence

MIT. See [LICENSE](LICENSE).
