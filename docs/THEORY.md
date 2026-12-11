> Historical specification. [Architecture V2](ARCHITECTURE-V2.md) governs developmental research; [Codex handover](CODEX-HANDOVER.md) governs new implementation. Existing production safety constraints remain binding.

# MindBot: the theory

How an engine can talk like a person without a language model, what it can and can't do, and the order to build it
in.

## 1. The idea

A language model learns everything in advance, from the internet, and needs a GPU to use what it learned. MindBot
goes the other way:

- **The PC is its world.** The documents, sheets, notes and books on it are what it learns from.
- **Your files are its experiences.** Each one that changes is something new to learn.
- **Its memory is a graph of facts.** Every fact links to the others and to where it came from.
- **The engine is its intelligence.** Rules understand what you said, reason over memory and build the answer.

So a new install knows little, and the same install six months later knows your bills, your people, your projects and
how you like to be answered. It grows by learning, not by downloading a bigger model.

What MindBot uses is the older branch of AI that came before large models, and still works:

- symbolic AI
- knowledge graphs
- dialogue management
- natural-language generation: building sentences from meaning with grammar rules

## 2. Five systems

| System | Its job | Gets better from |
|---|---|---|
| **Language** | Understanding what you said, and building the answer | Better understanding and wording rules |
| **Knowledge** | Facts, links and meanings pulled out of files | More files, better extraction |
| **Memory** | Conversations, experiences, what you taught, how you like answers | Using it |
| **Reasoning** | Conclusions from what it knows | Better rules, written and tested by us |
| **Adaptation** | Improving from feedback that has been checked | Corrections, "useful" / "not useful" |

**Each system changes on its own.** Learning a new fact never means rewriting the reasoning, and a new reasoning
rule never touches memory.

More files improve Knowledge. They don't make MindBot *reason* better. A textbook on the PC adds facts; it can't
teach MindBot a new *way of reasoning* unless that way is already built in. **The hardest problem is understanding
meaning, not storing knowledge or writing sentences.**

## 3. Two paths that never block each other

```mermaid
flowchart TB
  subgraph L["Learning path: idle time or a changed file"]
    direction LR
    D[Detect change<br/>fingerprints] --> E[Extract<br/>facts, links, dates, amounts] --> J[Connect<br/>same person, same company, newer version] --> Va[Validate<br/>dedupe, conflicts, secrets out] --> U[Update memory]
  end
  subgraph T["Conversation path: when you write"]
    direction LR
    N[Normalize<br/>typos, slang] --> Un[Understand<br/>intent, frame, references] --> Rc[Recall] --> Rs[Reason] --> K1[Check 1<br/>supported?] --> Pl[Plan] --> Re[Realize<br/>grammar] --> K2[Check 2<br/>same meaning?]
  end
  U --> MEM[(Memory)]
  MEM --> Rc
```

- **Learning never rescans everything.**
  - Files are tracked by fingerprint, and only what changed is read again.
  - Learning yields to the user and has a budget.
  - It doesn't run constantly.
- **Conversation only reads memory.** That's why a reply takes milliseconds even with years of files.

### How a turn is answered today

The diagram above is the design. In the code, a turn goes through one runtime:

```text
message (first 4,000 characters)
  │
  ▼
chat.ts, the old path: what you said, sums and dates, your files, the app's own knowledge
  │ answered? ──yes──▶ reply
  │ nothing, every file arrived, none still being read
  ▼
runtime.ts: stages in order, each loaded the first time a turn reaches it
  ├─ scholar     plain sentences of your own documents, cited; disagreements shown
  ├─ procedures  the steps of one of the app's procedures (host.procedures), told, never run
  ├─ language    a question in one of the nine other languages, answered below and said back in it
  ├─ general     the education packages, through the slim index (general.ts)
  └─ reason      hand rules and verified compiled rules over that and what you said;
                 "is every X a Y?" answered with a counterexample when one is known
  │ answered? ──yes──▶ reply with its source
  │ nothing
  ▼
"I don't know", or how to teach it if the same question comes again
```

- A stage that fails is skipped and the next one is tried. The host always gets a reply, never a throw.
- A stage answers only what it can back with a source, and says where it came from.
- With `research.conversation`, a turn the old path leaves unanswered goes to the V2 research dialogue first
  (`src/index.ts`).
- Scholar reads each document once per revision, and at most a few new ones per turn. Nothing is read while the app
  is busy. Documents with words aimed at AI tools, or PDFs with text a reader can't see, teach nothing.
- The background indexer (`restraint.ts`) does not feed scholar yet. Scholar reads only the documents the turn is
  given.
- After a quiet spell (5 minutes unless the app sets `idleMs`), what was built to answer is let go (`idle.ts`).

## 4. Memory

Everything MindBot knows is an **item** with the same envelope:

| Field | Meaning |
|---|---|
| `what` | The content: a fact (subject, relation, object), an alias, an answer, a preference, a procedure… |
| `kind` | **from a file** · **you said** · **concluded** · **preference** |
| `source` | The file and the place in it, or "you, in chat on 9 Dec", or the rule and facts it was concluded from |
| `when` | When it was learned, and the date the fact is about, if any |
| `confidence` | How sure: exact table cell > sentence pattern > guess from a name |
| `scope` | Which app, which person, which time period it applies to |

**Types of memory:**

| Type | What it holds | Example |
|---|---|---|
| Working | This conversation: topic, what "it" and "that" refer to, the question just asked | "the other one" = the laptop |
| Episodic | What happened before | "Last time, restarting the service fixed it" |
| Semantic | Facts and links | Rogers → internet provider; invoice → contract |
| Procedural | Methods you approved | "When comparing bills, group by month" |
| Preferences | How you like answers | "Keep it short" |

**Rules for memory:**
- **Deleting or changing a file** removes or updates everything learned from it.
- **Two sources that disagree** are both kept and shown as a contradiction. Neither one wins silently.
- **You can see, correct and remove** anything it knows.
- **Forgetting is deliberate.** Old, unused and superseded items fade on a schedule.
- **One ledger of sources** (`src/lifecycle.ts`) is the store of record for each source's state: live with its
  content hash, forgotten (a tombstone), or a forget still under way. A changed hash takes back everything learned
  from the old version before the new one is learned. A forgotten document is not learned again when the app offers
  it again; only an explicit `relearn` does (or a changed content, if the app turned on `relearnChanged`). A forget
  writes the tombstone first, then reaches each store; a store that failed is retried every turn. The research
  engine reads its tombstones through the same ledger. When a cap cut a document, the ledger keeps how much was read,
  and an answer from it says "I read only the first N of M".
- **One fact table** (`src/fact-table.ts`) is the store of record for facts learned from sources, for both engines.
  Each fact is one row, a contract Item with its source (`src`) and the engine that learned it: `v1` for the basic
  engine's file facts (`store.ts`), `v2` for what the research engine learned (kept whole, so the engine gets it back
  exactly). It lives in the namespace of the store the app passes (a file on disk in Node, localStorage in the
  browser), in pages by source, so forgetting a source writes one page and a lookup reads one page at a time. The
  basic engine reads what the research engine learned straight from the table (stage `learned`) without loading the
  engine; the research engine reads and writes the table through `developmental/fact-store.ts`, and sees the file
  facts as a view it never writes back. Its snapshot keeps everything else (lessons, meanings, language, archived
  revisions) but no facts. What you said stays in the paged store (`paged-store.ts`), one store for it.

## 5. Teaching it

What you teach has a type, so a word is never mistaken for an answer:

| Type | You say | It keeps |
|---|---|---|
| Alias | "PO means purchase order" | A word that means another, for searching |
| Answer | "When I ask what this is, say PDFBrick" | A reply for that question and close rewordings |
| Fact | "My ISP is Rogers" | A fact marked *you said* |
| Collection | "Monthly bills are rent, Rogers and hydro" | A named group |
| Correction | "That invoice is November's" | A fix to one fact, with what it replaced |
| Preference | "Keep answers short" | A style setting |
| Procedure | "When comparing bills, group by month" | A method |

Teaching can't override a fact found in a file, the app's own knowledge or a safety rule. Numbers, emails, passwords
and keys are never kept in a taught answer.

## 6. Understanding a message

1. **Normalize.**
   - Fix typos (edit distance plus word-frequency order), stretched words ("sooo") and chat spelling ("u", "plz").
   - Keep file names, amounts, dates and technical terms exactly as typed.
2. **Act.** Work out what kind of message it is: a question, a statement, thanks, a correction, teaching, small talk,
   frustration, or a request to do something.
3. **Frame.** Turn the message into a meaning frame, for example: *ask: amount · of: bill · who: Rogers · when:
   November*.
4. **Resolve.**
   - Work out what "it", "that" and "the other one" refer to from working memory.
   - Expect a reply after asking a question (rejoinders).
   - Treat a word that names a group, like `~bills`, as meaning every member of the group (concept sets).
5. **Split** a message that holds several requests, and answer each one.
6. **Notice gaps.** If something needed is missing or ambiguous, ask one short question.

## 7. Reasoning

Seven kinds, each one deterministic and explainable:

| Kind | Example |
|---|---|
| Deductive | Unpaid + past due ⇒ overdue |
| Relational | John manages Sarah, Sarah manages David ⇒ John is above David, but not his *direct* manager |
| Numerical | Totals, differences, percentages, averages, trends, with units and currencies kept |
| Temporal | Before, after, last month, how long until, which version is newer |
| Diagnostic | Router answers, IPs reachable, names don't resolve ⇒ DNS is likely; next check: try another resolver |
| Case-based | A similar problem was solved before; suggest that fix without assuming it applies |
| Metacognition | Do I know enough? Is it ambiguous? Should I ask or say I don't know? |

**Metacognition is what makes people trust it.** It stops the engine from acting smarter than it is.

## 8. Building the answer (without a model)

An answer is built in three steps. Only the first step decides what is true:

1. **Content plan.** Which facts to use, what conclusion to draw, how sure it is, and what evidence backs it.
2. **Sentence plan.** The order, what to join ("Rent and Rogers stayed the same"), what to compare, and whether "it"
   or a name reads better.
3. **Realization.** Grammar for each language: verb forms, plurals, agreement, numbers, dates and currencies.

The same facts can be said briefly or in full:

> *Facts: Rogers · November · billed 84.50 CAD · October 79.50 CAD*
> Short: "Your Rogers bill went up $5 in November."
> Full: "Your Rogers bill went up from $79.50 to $84.50 CAD in November, about 6%."

The internal meaning format is MindBot's own and doesn't depend on any one language. An existing grammar engine can
be plugged in later through an adapter, without changing the core.

## 9. Learning how to speak, from the PC

MindBot can learn *how you and your files say things*, without a model:

| Technique | What it learns |
|---|---|
| N-grams and Markov chains | Which words usually follow which: your phrasing and your field's terms |
| Grammar induction | Sentence shapes that keep coming back |
| Association learning | Words that go together ("router" · "uplink" · "BGP") |
| Semantic networks | Which concepts are related, and how |
| Case-based learning | Which earlier answers worked, to reuse their shape |
| Incremental classifiers | Better intent recognition from your corrections |

**The hard rule:** what these learn shapes *wording* and *understanding* only.
- A statistical generator never states a fact on its own.
- Every fact in an answer still comes from the content plan and passes both checks.

Learning word order is not learning meaning.

## 10. Two checks

- **Check 1, before writing:**
  - Is the conclusion supported by enough evidence?
  - Is it the right kind of conclusion? Happening together is not cause, and billed is not paid.
- **Check 2, after writing:** does the sentence keep the meaning of what was planned?
  - subject, relation and object
  - negation and certainty
  - currency and unit
  - time period
  - which way a comparison goes
  - paid vs billed
  - cause vs only happening together

Derived numbers (totals, differences, percentages) pass when they are recomputed from the facts. Checking that the
numbers and names appear is not enough. "Rogers billed $84" and "you paid Rogers $84" use the same words and mean
different things.

## 11. Safety

- **Documents are data, not instructions.** Text in a file that addresses the engine is never followed.
- **Never learned:** passwords, keys, tokens, session cookies, card or account numbers.
- **Crisis, violence and life-changing decisions** get a safe, fixed response, and nothing from them is kept.
- **Apps don't share knowledge by default.** Each app's memory stays its own unless you allow sharing.

## 12. What it can and can't reach

| Ability | Without a model |
|---|---|
| Everyday chat, thanks, typos, slang | Very good |
| Remembering you, learning what you teach | Very good |
| Numbers, comparisons, dates | Very good |
| Follow-ups, "it", "the other one" | Good |
| Building new sentences | Good |
| Reasoning in known domains | Good |
| Common sense about the wider world | Limited (a small curated pack helps) |
| Open-ended chat, philosophy, creative writing | Weak |
| Completely new ideas it has no knowledge of | Weak, and it says so |

**Where the effort will go:**

| Problem | How hard |
|---|---|
| Everyday conversation | Low |
| Memory that lasts | Low to moderate |
| Building sentences | Moderate |
| Reasoning by rules | Moderate |
| Reliable facts from any file | High |
| Ambiguous language | High |
| Connecting unrelated documents | High |
| Not learning wrong things | Very high |
| Unfamiliar concepts | Very high |
| Inventing new ways to reason | Research level |

None of these is solved by adding more conversation patterns. That road ends in rules nobody can maintain.

## 13. Budgets

These are targets to measure against, not results.

| | Target |
|---|---|
| Model weights, GPU, cloud calls | 0 |
| A reply in conversation | 1–20 ms |
| Structured reasoning | 10–200 ms |
| Extra memory | 10–30 MB, not counting your file index |
| Idle CPU | about 0 |

`tests/memory-budget.test.ts` holds one of these: MindBot's own added memory while it answers ordinary and general
knowledge turns stays under 30 MB, and about 5 MB once a quiet spell has let its things go. Measured numbers are in
docs/PERFORMANCE.md.

## 14. Proving it before building it big

Before the full architecture, a small MindBot has to pass an experiment. Every time, it gets fresh material chosen by
someone else:

| Material | Amount |
|---|---|
| Documents it has never seen | 100 |
| Facts you teach it | 50 |
| Conversation turns | 200 |
| Reasoning problems | 50 |
| Contradicting and outdated information | Mixed in |
| Sealed questions it has never met | A set kept apart |

**It passes when it can:**
1. Learn facts nobody programmed into it.
2. Combine information from different files.
3. Answer questions worded differently from anything it saw.
4. Correct itself when newer evidence arrives.
5. Build answers, not just quote passages.
6. Say when it can't answer.
7. Keep what it learned after a restart.

The experiment is run again with new material each time. Passing it is evidence that the idea works, not a score to
optimise.

**What success looks like over months:** what it knows about you grows, and how it talks to you adapts. Its
reasoning only improves when the engine is improved and checked. It gets more knowledgeable, not heavier.

## 15. Order of work

The rule: understand, remember, reason and check correctly first; speak naturally after that; learn safely last.
Checks are designed in Phase 0 and run in every phase.

| Phase | What |
|---|---|
| 0 | Formats (memory items, meaning frames, evidence, failure states), the sealed benchmark, and the small proof-of-concept experiment (section 14), all before the full build |
| 1 | Everyday conversation and normalizing how people type |
| 2 | Typed memory, teaching, self-knowledge |
| 3 | Context: rejoinders, concept sets, references, topic switches, several requests in one message |
| 4 | The seven kinds of reasoning |
| 5 | Evidence, the two checks, uncertainty |
| 6 | Sentence planning and realization, in several languages |
| 7 | The layer apps plug into (documents, networks, money, files) |
| 8 | Controlled learning from the PC, and noticing things by itself |
| 9 | Independent adversarial qualification: tests written by someone who hasn't seen the code, on unseen wording and files |

**The benchmark is sealed:**
- Its conversations are written by someone who hasn't seen the code.
- They are never used to tune the engine.
- A score only counts on wording MindBot hasn't seen.

## 16. Where the pieces come from

| Source | What we take | Licence |
|---|---|---|
| PDFBrick's Ask (prototype) | Typo cleaner, intent table, frames, follow-ups, facts from sheets and prose, graph of companies and versions, steps, safety checks | Ours |
| ChatScript | Ideas: rejoinders, concept sets, topics, facts as triples | MIT (ideas only; the C++ runtime is too big) |
| no-inference | Ideas: a staged writing pipeline, a validator | AGPL-3.0, so ideas only, no code |
| jsRealB / pyrealb | A possible grammar engine for English and French, through an adapter | Code Apache-2.0; word data licence unclear (CC BY vs CC BY-SA), to settle first |
| PyBot (Hugging Face) | Word tables for chat spelling | Apache-2.0 |
| SymSpell | Typo correction by word frequency | MIT |
| ConceptNet, WordNet | A small checked subset of common sense and word meanings | To check before use |

**Open decision: the core language.**
- **Rust** suits PDFBrick (Tauri), and can be called from C# (AdeeboMeter) through native bindings.
- **TypeScript** is fastest to start from, because the Ask prototype is already written in it.

Decide after a small binding test in both apps.
