import { studyTaxonomy } from "./study.ts";
import type { MindBotV2 } from "./v2.ts";

export async function handleStudyCommand(engine:MindBotV2, curriculum:string, input:string) {
  if (input.toLowerCase() === "help") return [
    "teach NAME | LESSON", "correct NAME | REVISED LESSON", "show lesson NAME", "forget lesson NAME",
    "progress", "rehearse", "Is ENTITY a member of CLASS?", "Does ENTITY have the property PROPERTY?",
    "How can ENTITY go from STATE to STATE?"
  ].join("\n");
  const match = /^(teach|correct) ([a-z0-9][a-z0-9 -]{0,39})\s*\|\s*([\s\S]+)$/i.exec(input);
  const book = /^(forget|show) lesson ([a-z0-9][a-z0-9 -]{0,39})$/i.exec(input);
  if (match || book) {
    const label = (match ?? book)![2].trim().toLowerCase();
    const source = "lesson:" + curriculum + ":" + label;
    const memory = engine.exportSnapshot();
    const history = memory.revisions?.filter(item => item.source === source) ?? [];
    const previous = memory.facts.filter(f => f.source === source);
    if (book) {
      if (book[1].toLowerCase() === "forget") {
        await engine.forget(source);
        return "Forgot lesson “" + label + "” and its dependent learning.";
      }
      return previous.length ? "Lesson “" + label + "” has " + previous.length + " active reports in revision " + previous[0].revision + "." :
        "There are no active reports for lesson “" + label + "”.";
    }
    const text = match![3].trim();
    if (!text || text.length > 65536) throw Error("Invalid lesson length");
    const hash = async (value:string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))),
      byte=>byte.toString(16).padStart(2,"0")).join("");
    const digest = await hash(text);
    if (previous.length && history.at(-1)?.digest === digest) return "That version of “" + label + "” is already recorded.";
    if (match![1].toLowerCase() === "correct" && !previous.length) return "There is no active lesson with that name to correct.";
    if (match![1].toLowerCase() === "teach" && previous.length) return "A lesson already uses that name. Use “correct " + label + " | …” to revise it.";
    const revision = String(history.length + 1);
    const result = await studyTaxonomy(engine,{source,revision,text},curriculum,hash,undefined,true);
    if (!result.reported) return "I could not extract any supported statements from that lesson.";
    return "Recorded " + result.reported + " reports in “" + label + "”, revision " + revision +
      (result.unresolved ? ". Unresolved passages: " + result.unresolved : "") + ".";
  }
  if (input === "rehearse") {
    const review = await engine.rehearse();
    return review ? "Practice " + review.exercise + ": " + review.outcome + "." : "No exercises are due.";
  }
  if (input === "progress") {
    const memory = engine.exportSnapshot();
    const facts = memory.facts.filter(f => f.provenance?.scope === curriculum);
    return "This curriculum has " + new Set(facts.map(f => f.source)).size + " active sources and " +
      facts.length + " reported observations.";
  }
  return undefined;
}
