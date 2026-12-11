import { extractTaxonomy } from "./pipeline.ts";
import { extractStudyClaim } from "./scholar.ts";
import type { Atom } from "./mir.ts";

export type Reading = { atom: Atom; negative: boolean; line: number; sentence: number };
const label = "[a-z][a-z0-9-]*(?: [a-z][a-z0-9-]*){0,5}";
const trait = new RegExp("^(" + label + ") (has|lacks|does not have) the property (" + label + ")\\.$");
const practice = new RegExp("^practice example: (" + label + ") in state (" + label + ") (predicts|does not predict) state (" + label + ")\\.$");
const phrasing = /^when i ask "([^"]{1,120})", i mean "([^"]{1,120})"\.$/;
const law = new RegExp("^every member of (" + label + ") has the property (" + label + ")(?: unless it has the property (" + label + "))?\\.$");
const counterfactual = /\b(?:may|might|if|unless|never|not|and|or|formerly|alleged|possibly)\b/;
const transition = new RegExp("^(" + label + ") (?:went|changed) from (" + label + ") to (" + label + ") after (" + label + ")\\.$");
const state = new RegExp("^(" + label + ") is (not )?in state (" + label + ")\\.$");
const clean = (...values:string[]) => values.every(v => v.length <= 80 && !counterfactual.test(v));

export function readCurriculum(text: string, curriculum: string) {
  if (!/^[a-z0-9-]{1,24}$/.test(curriculum) || typeof text !== "string" || text.length > 65536) throw Error("Invalid curriculum input");
  const lines = text.split(/\r?\n/);
  if (lines.length > 512) throw Error("Line budget");
  const readings: Reading[] = [];
  let unresolved = 0, sentences = 0;
  const individual = (v:string) => curriculum + ":individual:" + v;
  const category = (v:string) => curriculum + ":class:" + v;
  for (const [index,line] of lines.entries()) {
    const parts = line.trim().split(/(?<=\.)\s+(?=[a-z])/i);
    for (const [sentence,part] of parts.entries()) {
      if (++sentences > 512) throw Error("Sentence budget");
      const input = part.trim().toLowerCase();
      const emit = (relation:string,args:string[],negative=false) =>
        readings.push({atom:{relation,args},negative,line:index+1,sentence});
      const edge = extractTaxonomy({id:"document",revision:"1",text:input}).edges[0];
      if (edge) {
        emit(edge.predicate,[edge.predicate === "member" ? individual(edge.subject) : category(edge.subject),category(edge.object)],edge.negative);
        continue;
      }
      const example = practice.exec(input);
      if (example && clean(example[1],example[2],example[4])) {
        emit("practice-transition",[individual(example[1]),"state:"+example[2],"state:"+example[4]],example[3] === "does not predict");
        continue;
      }
      const phrased = phrasing.exec(input);
      if (phrased) {
        const answer = /^does ([a-z][a-z0-9-]{0,39}) (use|mean) ([a-z][a-z0-9-]{0,39})\?$/.exec(phrased[2]);
        if (answer && clean(answer[1],answer[3]) && !counterfactual.test(phrased[1])) {
          emit("question-example",[phrased[1],answer[2] === "use" ? "uses" : "defined-as",answer[1],answer[3]]);
          continue;
        }
      }
      const rule = law.exec(input);
      if (rule && clean(rule[1],rule[2],...(rule[3] ? [rule[3]] : []))) {
        emit("curriculum-property-law",[category(rule[1]),rule[2],...(rule[3] ? [rule[3]] : [])]);
        continue;
      }
      const property = trait.exec(input);
      if (property && clean(property[1],property[3])) {
        emit("property",[individual(property[1]),property[3]],property[2] !== "has");
        continue;
      }
      const step = transition.exec(input);
      if (step && clean(...step.slice(1))) {
        emit("demonstrated-transition",[individual(step[1]),"state:"+step[2],step[4],"state:"+step[3]]);
        continue;
      }
      const condition = state.exec(input);
      if (condition && clean(condition[1],condition[3])) {
        emit("state:"+condition[3],[individual(condition[1])],!!condition[2]);
        continue;
      }
      const claim = extractStudyClaim(part,{id:"document",revision:"1",line:index+1});
      if (claim) {
        const relation = claim.relation === "is-a" ? "member" : claim.relation;
        emit(relation,[individual(claim.subject),relation === "member" ? category(claim.object) : curriculum+":term:"+claim.object]);
      } else unresolved++;
    }
  }
  return {readings,unresolved};
}
