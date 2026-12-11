import type { Atom, MindBotV2 } from "./v2.ts";

const term = "[a-z][a-z0-9-]*(?: [a-z][a-z0-9-]*){0,5}";
const explicit = new RegExp(`^is (?:the )?(${term}) (a member of|in the class|an instance of|a subclass of|a subtype of) (${term})\\?$`, "i");
const followUp = new RegExp(`^what about (${term})\\?$`, "i");

export class ResearchDialogue {
  private relation: "member" | "subclass" = "member";
  private subject: string | undefined;

  private readonly engine: MindBotV2;
  private readonly curriculum: string;

  constructor(engine: MindBotV2, curriculum: string) {
    this.engine = engine;
    this.curriculum = curriculum;
    if (!/^[a-z0-9-]{1,24}$/.test(curriculum)) throw new Error("Invalid curriculum identity");
  }

  reset() {
    this.subject = undefined;
  }

  answer(text: string) {
    if (text.length > 200) return undefined;
    const normalized = text.trim().toLowerCase();
    const trait = /^does ([a-z][a-z0-9 -]{0,79}?) have the property ([a-z][a-z0-9 -]{0,79})\?$/.exec(normalized);
    if (trait) {
      this.reset();
      const [,subject,property] = trait;
      const report = this.engine.queryProperty(this.curriculum,this.curriculum+":individual:"+subject,property);
      const claim = subject + " has the property " + property;
      const text = report.state === "candidate" ? "The curriculum rule suggests that " + claim + "." :
        report.state === "reported" ? "The sources report that " + claim + "." :
        report.state === "refuted" ? "The sources explicitly report that " + subject + " lacks the property " + property + "." :
        report.state === "conflicting" ? "The sources disagree about whether " + claim + "." :
        "I have no supported conclusion about whether " + claim + ".";
      return {text,evidence:report.evidence};
    }
    const plan = /^how (?:can|could) ([a-z][a-z0-9 -]{0,79}?) go from ([a-z][a-z0-9 -]{0,79}?) to ([a-z][a-z0-9 -]{0,79})\?$/.exec(normalized);
    if (plan) {
      this.reset();
      const [,subject,before,after] = plan;
      const args = [this.curriculum + ":individual:" + subject];
      const procedure = this.engine.composeProcedure(this.curriculum,[{relation:"state:"+before,args}],{relation:"state:"+after,args});
      if (!procedure) return {text:"I have no demonstrated procedure for that transition.",evidence:[]};
      const actions = procedure.steps.map(step => step.action);
      return {text:actions.length ? "The demonstrations suggest trying " + actions.join(", then ") + "." :
        subject + " is already in the requested state.",
        evidence:this.engine.evidenceDetails([procedure.premise,...procedure.steps.flatMap(step=>step.evidence)])};
    }
    const property = /^(does) ([a-z][a-z0-9 -]{0,79}?) (use|mean) ([a-z][a-z0-9 -]{0,79})\?$/.exec(normalized);
    if (property) {
      this.reset();
      const [, ,subject,verb,object] = property;
      const report = this.engine.query({relation: verb === "use" ? "uses" : "defined-as",
        args: [this.curriculum + ":individual:" + subject, this.curriculum + ":term:" + object]});
      const wording = subject + (verb === "use" ? " uses " : " means ") + object;
      const text = report.state === "positive-support" ? "The sources report that " + wording + "." :
        report.state === "negative-support" ? "The sources explicitly reject the claim that " + wording + "." :
        report.state === "conflicting" ? "The sources disagree about whether " + wording + "." :
        "I have no report about whether " + wording + ".";
      return { text, evidence: report.evidence };
    }
    const question = explicit.exec(normalized);
    const follow = followUp.exec(normalized);
    if (!question && !follow) {
      this.reset();
      const atom = this.engine.resolveConstruction(normalized, this.curriculum);
      if (!atom) return undefined;
      const academic = ["uses","defined-as"].includes(atom.relation) && atom.args.length === 2;
      const grounded = academic ? {relation:atom.relation,args:[this.curriculum+":individual:"+atom.args[0],
        this.curriculum+":term:"+atom.args[1]]} : atom;
      const scoped = this.engine.query(grounded);
      const report = academic && scoped.state === "unknown" ? this.engine.query(atom) : scoped;
      const description = atom.relation + "(" + atom.args.join(", ") + ")";
      const responses: Record<string, string> = {
        "positive-support": "The sources support " + description + ".",
        "negative-support": "The sources explicitly reject " + description + ".",
        conflicting: "The sources disagree about " + description + ".",
        unknown: "I have no report about " + description + "."
      };
      return { text: responses[report.state], evidence: report.evidence };
    }
    const subject = question?.[1] ?? this.subject;
    const category = question?.[3] ?? follow?.[1];
    if (!subject || !category) return undefined;
    if ([subject, category].some(label => label.length > 80 ||
      /\b(not|may|might|could|if|and|or|former|is|was|all|every|never)\b/.test(label))) return undefined;

    if (question) this.relation = ["a subclass of", "a subtype of"].includes(question[2]) ? "subclass" : "member";
    this.subject = subject;
    const atom: Atom = {
      relation: this.relation,
      args: [this.curriculum + (this.relation === "member" ? ":individual:" : ":class:") + subject, this.curriculum + ":class:" + category]
    };
    const result = this.engine.query(atom);
    if (result.state === "unknown") {
      const proof = this.engine.explainTaxonomy(atom);
      if (proof) return {
        text: `A candidate classification puts ${subject} in ${category} through reported subclass links.`,
        evidence: proof.steps.map(step => ({ ...step, negative: false, span: undefined })),
        proof
      };
      if (this.relation === "member") {
        const candidate = this.engine.classifyByExample(this.curriculum,atom.args[0],atom.args[1]);
        if (candidate) return {text:"The examples suggest " + subject + " may be a member of " + category +
          ". It has the property " + candidate.property + ", shared by " + candidate.inside +
          " labelled members and explicitly absent from " + candidate.outside + " labelled nonmembers.",
          evidence:candidate.evidence};
      }
    }
    const classification = this.relation === "member" ? "a member of" : "a subclass of";
    const textByState = {
      "positive-support": `The study sources report that ${subject} is ${classification} ${category}.`,
      "negative-support": `The study sources report that ${subject} is not ${classification} ${category}.`,
      conflicting: `The study sources disagree about whether ${subject} is ${classification} ${category}.`,
      unknown: `I have no report about whether ${subject} is ${classification} ${category}.`
    } as const;
    return { text: textByState[result.state as keyof typeof textByState], evidence: result.evidence };
  }
}
