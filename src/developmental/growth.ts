import {DevelopmentalLab, type Example, type Meaning} from "./lab.ts";
export type Act = "acknowledge"|"clarify"|"answer"|"close";
export type Experience = {kind:"language";example:Example}|{kind:"feedback";context:string;act:Act;reward:-1|1}|{kind:"reject";text:string};
/** Where an experience came from in the research engine's memory (MIR evidence: a fact's source, revision and id). */
export type ExperienceRef={source:string;revision:string;id:string};
type Entry={id:number;event:Experience;ref?:ExperienceRef};
const acts:Act[]=["acknowledge","clarify","answer","close"];
const bounded=(x:unknown):x is string=>typeof x==="string"&&x.trim().length>0&&x.length<=256;
function valid(e:Experience):boolean {
 if(e.kind==="language")return !!e.example&&[e.example.text,e.example.relation,e.example.subject,e.example.object].every(bounded);
 if(e.kind==="feedback")return bounded(e.context)&&acts.includes(e.act)&&(e.reward===1||e.reward===-1);
 return e.kind==="reject"&&bounded(e.text);
}
const copy=<T>(x:T):T=>JSON.parse(JSON.stringify(x)) as T;
const validRef=(r:unknown):r is ExperienceRef=>!!r&&typeof r==="object"&&["source","revision","id"].every(k=>bounded((r as Record<string,unknown>)[k]));
export class Growth {
 private journal:Entry[]=[];
 private cursor=0;
 private next=1;
 private language=new DevelopmentalLab();
 private facts=new Map<string,{meaning:Meaning;ids:number[]}>();
 private policy=new Map<string,{positive:number;negative:number}>();
 private questions=new Set<string>();
 private readonly enabled:boolean;
 constructor(enabled=true){this.enabled=enabled;}
 /** Journals an experience. `ref`: the MIR evidence it was read from (v2.ts experience), so every proof this view
  *  gives can be traced back to the facts it stands on (evidence()). */
 observe(event:Experience,ref?:ExperienceRef):number|undefined{
  if(!this.enabled||this.journal.length>=1000||!valid(event)||(ref!==undefined&&!validRef(ref)))return;
  const id=this.next++;this.journal.push({id,event:copy(event),...(ref?{ref:copy(ref)}:{})});return id;
 }
 /** The MIR evidence behind journal entries (a path's proof, an association's ids), in order; entries observed
  *  without a reference are left out. */
 evidence(ids:number[]):ExperienceRef[]{
  const byId=new Map(this.journal.map(e=>[e.id,e.ref]));
  return ids.flatMap(id=>{const r=byId.get(id);return r?[copy(r)]:[];});
 }
 // Explicit host-driven consolidation; no timers, filesystem access or external calls.
 sleep(limit=32):number{
  if(!Number.isSafeInteger(limit)||limit<0||limit>1000)throw new RangeError("Invalid replay budget");
  let count=0;
  while(this.cursor<this.journal.length&&count<limit){
   const {id,event:e}=this.journal[this.cursor];
   if(e.kind==="language"){
    if(this.language.observe(e.example)){
     const {subject,relation,object}=e.example;
     const m={subject:subject.toLowerCase(),relation,object:object.toLowerCase()};
     const k=JSON.stringify(m),old=this.facts.get(k);
     this.facts.set(k,{meaning:m,ids:[...(old?.ids??[]),id]});
    }
   }else if(e.kind==="reject")this.language.reject(e.text);
   else{
    const k=JSON.stringify([e.context,e.act]),p=this.policy.get(k)??{positive:0,negative:0};
    if(e.reward===1)p.positive++;else p.negative++;
    this.policy.set(k,p);
   }
   this.cursor++;count++;
  }
  return count;
 }
 interpret(text:string){return this.language.interpret(text);}
 associations(entity:string){
  if(!bounded(entity))return [];
  const s=entity.toLowerCase();
  return copy([...this.facts.values()].filter(f=>f.meaning.subject===s||f.meaning.object===s));
 }
 // Only explicit observed relations; never infer transitivity from a name.
 path(subject:string,relation:string,object:string){
  if(![subject,relation,object].every(bounded))return;
  const start=subject.toLowerCase(),goal=object.toLowerCase();
  const q:{node:string;proof:number[]}[]=[{node:start,proof:[]}],seen=new Set([start]);
  for(let i=0;i<q.length;i++){
   const cur=q[i];
   for(const f of this.facts.values()){
    if(f.meaning.subject!==cur.node||f.meaning.relation!==relation)continue;
    const proof=[...cur.proof,...f.ids],node=f.meaning.object;
    if(node===goal)return {kind:"observed-relation-chain" as const,proof};
    if(!seen.has(node)){seen.add(node);q.push({node,proof});}
   }
  }
  return undefined;
 }
 choose(context:string):Act{
  if(!bounded(context))return "clarify";
  let best:Act="clarify",score=0;
  for(const act of acts){
   const p=this.policy.get(JSON.stringify([context,act]));
   if(p&&p.positive+p.negative>=3&&p.positive-p.negative>score){score=p.positive-p.negative;best=act;}
  }
  return best;
 }
 curiosity(context:string):boolean{
  if(!bounded(context)||this.questions.size>=100||this.questions.has(context)||this.choose(context)!=="clarify")return false;
  this.questions.add(context);return true;
 }
 // Candidate wording from an explicit example; round-trip check is not semantic proof.
 compose(m:Meaning):string|undefined{
  if(![m.subject,m.relation,m.object].every(bounded))return;
  for(const {event:e} of this.journal.slice(0,this.cursor)){
   if(e.kind!=="language"||e.example.relation!==m.relation)continue;
   const x=e.example;
   const words=x.text.trim().replace(/\.$/,"").split(/\s+/);
   const candidate=words.map(w=>w.toLowerCase()===x.subject.toLowerCase()?m.subject:w.toLowerCase()===x.object.toLowerCase()?m.object:w).join(" ");
   const back=this.interpret(candidate);
   if(back&&back.subject===m.subject.toLowerCase()&&back.object===m.object.toLowerCase()&&back.relation===m.relation)return candidate;
  }
  return undefined;
 }
 forget(id:number):boolean{
  if(!this.journal.some(e=>e.id===id))return false;
  const processed=new Set(this.journal.slice(0,this.cursor).map(e=>e.id));
  this.journal=this.journal.filter(e=>e.id!==id);
  this.rebuild(this.journal.filter(e=>processed.has(e.id)).length);return true;
 }
 private rebuild(count:number){
  this.cursor=0;this.language=new DevelopmentalLab();this.facts.clear();this.policy.clear();this.questions.clear();this.sleep(count);
 }
 snapshot(){return copy({version:1 as const,journal:this.journal,cursor:this.cursor,next:this.next});}
 static restore(data:ReturnType<Growth["snapshot"]>):Growth{
  if(!data||data.version!==1||!Array.isArray(data.journal)||data.journal.length>1000||!Number.isSafeInteger(data.cursor)||data.cursor<0||data.cursor>data.journal.length||!Number.isSafeInteger(data.next)||data.next<1)throw new Error("Invalid snapshot");
  let last=0;
  for(const e of data.journal){if(!e||!Number.isSafeInteger(e.id)||e.id<=last||e.id>=data.next||!e.event||!valid(e.event)||(e.ref!==undefined&&!validRef(e.ref)))throw new Error("Invalid entry");last=e.id;}
  const g=new Growth();g.journal=copy(data.journal);g.next=data.next;g.rebuild(data.cursor);return g;
 }
 stats(){return {pending:this.journal.length-this.cursor,processed:this.cursor,relations:this.facts.size,language:this.language.stats(),policyContexts:this.policy.size};}
 clear(){this.journal=[];this.rebuild(0);}
}
