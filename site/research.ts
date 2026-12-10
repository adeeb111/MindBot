import { BrowserStore } from "../src/developmental/browser-store";
import { ResearchDialogue } from "../src/developmental/dialogue";
import { studyTaxonomy } from "../src/developmental/study";
import { Genesis, MindBotV2, type Atom, type Lesson, type EvidenceRef } from "../src/developmental/v2";

const form = (id: string) => document.getElementById(id) as HTMLFormElement;
const status = document.getElementById("status")!;
const result = document.getElementById("result")!;
let instance: { store: BrowserStore; engine: MindBotV2; dialogue: ResearchDialogue } | undefined;
let busy = false;

async function run(action: () => Promise<unknown> | unknown) {
  if (busy) return;
  busy = true;
  try {
    result.textContent = JSON.stringify(await action(), null, 2);
    status.textContent = "Ready.";
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : String(error);
  } finally {
    busy = false;
  }
}

function onSubmit(id: string, action: (input: FormData) => Promise<unknown> | unknown) {
  form(id).addEventListener("submit", event => {
    event.preventDefault();
    const input = new FormData(form(id));
    void run(() => action(input));
  });
}

function opened() {
  if (!instance) throw new Error("Open an instance first.");
  return instance;
}

async function digest(text: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
}

onSubmit("instance", async input => {
  const namespace = String(input.get("instance"));
  const store = await BrowserStore.open(namespace);
  const engine = new MindBotV2(store);
  try {
    await engine.open();
  } catch (error) {
    store.close();
    throw error;
  }
  instance?.store.close();
  instance = { store, engine, dialogue: new ResearchDialogue(engine, "playground") };
  return { instance: namespace, innate: Genesis.primitives, reports: engine.exportSnapshot().facts.length };
});

onSubmit("study", async input => {
  const { engine } = opened();
  const source = String(input.get("source")).trim();
  const revision = String(input.get("revision")).trim();
  const text = String(input.get("text"));
  return studyTaxonomy(engine, { source, revision, text }, "playground", digest);
});

onSubmit("ask", input => opened().dialogue.answer(String(input.get("question"))) ??
  { message: "Ask “Is X a member of Y?” or follow up with “What about Z?”" });

onSubmit("practice", async input => {
  const parsed = JSON.parse(String(input.get("lesson"))) as Lesson | { lesson: Lesson; dependencies?: EvidenceRef[] };
  const { engine } = opened();
  if (parsed && "lesson" in parsed) await engine.practice(parsed.lesson, parsed.dependencies);
  else await engine.practice(parsed);
  return { candidates: engine.candidates() };
});

onSubmit("explain", input => {
  const premise = JSON.parse(String(input.get("premise"))) as Atom;
  const { engine } = opened();
  return { evidence: engine.query(premise), hypotheses: engine.explainCandidates(premise) };
});

document.getElementById("inspect")!.addEventListener("click", () => {
  void run(() => {
    const { engine } = opened();
    return { reportsAndPractice: engine.exportSnapshot(), hypotheses: engine.candidates(), nextGap: engine.nextGap() };
  });
});

document.getElementById("forget")!.addEventListener("click", () => {
  void run(async () => {
    const source = String(new FormData(form("study")).get("source")).trim();
    await opened().engine.forget(source);
    return { forgotten: source };
  });
});
