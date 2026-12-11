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
- **Your documents:** plain sentences in the files you add ("Kanata is in Ottawa"), each answer citing the document,
  and disagreements between documents shown.
- **Built-in knowledge:** 2,323 facts in seven subject packages (capitals, planets, units, logic, computing).
- **How-to steps:** the app's own procedures planned and told, never run from chat.
- **Other languages:** capital and place questions in nine languages, answered back in that language.
- **Its own sentences:** built from what it knows, not picked from a list of canned replies, two facts joined in one
  ("Japan is in Asia, and its capital is Tokyo.").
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

The code started from PDFBrick's Ask, exported at PDFBrick `ebdbfe4`. App-only parts sit behind a host
(`src/host.ts`). See [CLAUDE.md](CLAUDE.md).

What is in the repo now:
- Ask: conversation, memory, understanding and reasoning, then one runtime of stages (scholar, procedures,
  language, general, reason) for what the old path can't answer. See "How a turn is answered today" in
  [docs/THEORY.md](docs/THEORY.md). Two academies with open and sealed question sets.
- Memory: what you tell it, kept in one paged store with where each item came from. Tested to 100,000 facts with
  little held in memory.
- Built-in knowledge: eight CC0 education packages in `education/` (2,323 facts and 384 English lessons), and an
  idle-time curriculum with spaced review and a mentor desk. See [docs/EDUCATION-PACKAGES.md](docs/EDUCATION-PACKAGES.md).
- Grammar packs for ten languages, as data: English, Spanish, Hindi, French, Portuguese, Russian, Arabic, Bengali,
  Urdu and Chinese. No native speaker has checked them yet. See [docs/GRAMMAR-PACKS.md](docs/GRAMMAR-PACKS.md).
- Light by design: a test keeps MindBot's own added memory under 30 MB while answering, and what it built is let go
  after a quiet spell. Timings in [docs/PERFORMANCE.md](docs/PERFORMANCE.md).
- The V2 learning engine in `src/developmental/`, the SDK ([docs/SDK.md](docs/SDK.md)), and examiner tools for exams
  kept outside the repo.

Not done: a run on a real low-end PC, use inside PDFBrick and the other apps, exams held outside this repo, and
review of the packs and facts by native speakers and subject experts.
See [docs/V2-IMPLEMENTATION-TRACKER.md](docs/V2-IMPLEMENTATION-TRACKER.md) and
**[docs/THEORY.md](docs/THEORY.md)** for how and why it works.

## Licence

MIT. See [LICENSE](LICENSE).
