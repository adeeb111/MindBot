import type { Atom, MindBotV2 } from "./v2.ts";

const term = "[a-z][a-z0-9-]*(?: [a-z][a-z0-9-]*){0,5}";
const explicit = new RegExp(`^is (?:the )?(${term}) (?:a member of|in the class) (${term})\\?$`, "i");
const followUp = new RegExp(`^what about (${term})\\?$`, "i");

export class ResearchDialogue {
  private subject: string | undefined;

  constructor(private readonly engine: MindBotV2, private readonly curriculum: string) {
    if (!/^[a-z0-9-]{1,24}$/.test(curriculum)) throw new Error("Invalid curriculum identity");
  }

  reset() {
    this.subject = undefined;
  }

  answer(text: string) {
    if (text.length > 200) return undefined;
    const normalized = text.trim().toLowerCase();
    const question = explicit.exec(normalized);
    const follow = followUp.exec(normalized);
    if (!question && !follow) {
      this.reset();
      return undefined;
    }
    const subject = question?.[1] ?? this.subject;
    const category = question?.[2] ?? follow?.[1];
    if (!subject || !category) return undefined;
    if ([subject, category].some(label => label.length > 80 ||
      /\b(not|may|might|could|if|and|or|former|is|was|all|every|never)\b/.test(label))) return undefined;

    this.subject = subject;
    const atom: Atom = {
      relation: "member",
      args: [this.curriculum + ":individual:" + subject, this.curriculum + ":class:" + category]
    };
    const result = this.engine.query(atom);
    if (result.state === "unknown") {
      const proof = this.engine.explainTaxonomy(atom);
      if (proof) return {
        text: `A candidate classification puts ${subject} in ${category} through reported subclass links.`,
        evidence: proof.steps.map(step => ({ ...step, negative: false, span: undefined })),
        proof
      };
    }
    const textByState = {
      "positive-support": `The study sources report that ${subject} is a member of ${category}.`,
      "negative-support": `The study sources report that ${subject} is outside the class ${category}.`,
      conflicting: `The study sources disagree about whether ${subject} is a member of ${category}.`,
      unknown: `I have no report about whether ${subject} is a member of ${category}.`
    } as const;
    return { text: textByState[result.state as keyof typeof textByState], evidence: result.evidence };
  }
}
