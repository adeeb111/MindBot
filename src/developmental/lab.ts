// Experimental, supervised construction induction. No host access or implicit retention.
export type Example = { text: string; relation: string; subject: string; object: string };
export type Meaning = { relation: string; subject: string; object: string };
type Part = string | { slot: "subject" | "object" };
type Pattern = { relation: string; parts: Part[]; examples: Set<string> };
const tokens = (s: string) => s.trim().toLowerCase().match(/[\p{L}\p{N}\p{M}]+(?:['’-][\p{L}\p{N}\p{M}]+)*/gu) ?? [];
const valid = (s: string) => s.length > 0 && s.length <= 256;
export class DevelopmentalLab {
  private patterns = new Map<string, Pattern>();
  private blocked = new Set<string>();
  private observations: Example[] = [];
  private readonly enabled: boolean;
  constructor(enabled = true) { this.enabled = enabled; }
  observe(e: Example): boolean {
    if (!this.enabled || this.observations.length >= 1000 || ![e.text,e.relation,e.subject,e.object].every(valid)) return false;
    const words = tokens(e.text), a = tokens(e.subject), b = tokens(e.object);
    // Reject punctuation, negation and compound clauses rather than lose their meaning.
    if (!a.length || !b.length || words.length > 32 || /[^\p{L}\p{N}\s'’.-]/u.test(e.text) || /\b(not|never|no|and|or|but|if)\b/i.test(e.text) || e.text.replace(/\.$/, "").includes(".")) return false;
    const locate = (v: string[]) => words.flatMap((_,i) => v.every((w,j)=>words[i+j]===w) ? [i] : []);
    const ai=locate(a), bi=locate(b);
    if(ai.length!==1 || bi.length!==1 || (ai[0]<bi[0]+b.length && bi[0]<ai[0]+a.length)) return false;
    const parts: Part[]=[];
    for(let i=0;i<words.length;) {
      if(i===ai[0]) {parts.push({slot:"subject"});i+=a.length;}
      else if(i===bi[0]) {parts.push({slot:"object"});i+=b.length;}
      else {parts.push(words[i]);i++;}
    }
    if(!parts.some(p=>typeof p==="string")) return false;
    const key=JSON.stringify([e.relation,parts]);
    const exampleKey=JSON.stringify([a,b]);
    const p=this.patterns.get(key) ?? {relation:e.relation,parts,examples:new Set<string>()};
    if(p.examples.has(exampleKey)) return false;
    p.examples.add(exampleKey);this.patterns.set(key,p);this.observations.push({...e});return true;
  }
  interpret(text:string): Meaning | undefined {
    if(!valid(text) || /[^\p{L}\p{N}\s'’.-]/u.test(text) || /\b(not|never|no|and|or|but|if)\b/i.test(text) || text.replace(/\.$/, "").includes(".")) return;
    const w=tokens(text);
    // First experiment generalizes only single-token slots, never arbitrary spans.
    const matches=new Map<string,Meaning>();
    for(const [key,p] of this.patterns) {
      if(p.examples.size<3 || this.blocked.has(key) || p.parts.length!==w.length) continue;
      let subject="",object="",ok=true;
      p.parts.forEach((part,i)=>{if(typeof part==="string"){if(part!==w[i])ok=false;}else if(part.slot==="subject")subject=w[i];else object=w[i];});
      if(ok && subject && object) {const m={relation:p.relation,subject,object};matches.set(JSON.stringify(m),m);}
    }
    return matches.size===1 ? matches.values().next().value : undefined;
  }
  reject(text:string):void {
    if(!this.enabled || !valid(text))return;
    const w=tokens(text);
    for(const [key,p] of this.patterns) if(p.parts.length===w.length && p.parts.every((part,i)=>typeof part!=="string" || part===w[i]))this.blocked.add(key);
  }
  stats(){return {observations:this.observations.length,candidates:this.patterns.size,eligible:[...this.patterns].filter(([k,p])=>p.examples.size>=3&&!this.blocked.has(k)).length};}
  clear(){this.patterns.clear();this.blocked.clear();this.observations=[];}
}
