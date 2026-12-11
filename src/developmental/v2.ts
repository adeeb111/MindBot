// Experimental V2 vertical slice. No production entrypoint or external I/O.
import { fields, identifier as token, list, validateAtom as atom, type Atom } from "./mir.ts";
import { taxonomyProof, verifyTaxonomyProof, type TaxonomyProof } from "./taxonomy.ts";
import { assessCompetence, atomOf, closeLanguageBook, consolidate, emptyLanguageState, forgetLanguageSource, interpretAll, modelOf,
 validateLanguageState, validMeaning, validObservation, type LangMeaning, type LanguageObservation, type LanguageState } from "./language.ts";
export type { Atom } from "./mir.ts";
export type Rule={premise:Atom;conclusion:Atom;when?:{slot:number;equals:string}};
export type Lesson={id:string;positive:boolean;before:Atom;after:Atom};
export type Fact={id:string;source:string;revision:string;atom:Atom;negative:boolean;span?:string};
export type SourceRevision={source:string;revision:string;digest:string};
export type EvidenceRef={source:string;revision:string;id:string};
export type CandidateProof={premise:Atom;conclusion:Atom;rule:Rule;evidence:EvidenceRef};
export type Snapshot={version:1;facts:Fact[];lessons:Lesson[];revisions?:SourceRevision[];dependencies?:Record<string,EvidenceRef[]>;language?:LanguageState};
const revisionKey=(r:Pick<SourceRevision,"source"|"revision">)=>JSON.stringify([r.source,r.revision]);
const evidenceKey=(r:EvidenceRef)=>JSON.stringify([r.source,r.revision,r.id]);
function validRevision(r:unknown):r is SourceRevision{
 return fields(r,"source","revision","digest")&&token(r.source)&&token(r.revision)&&
  typeof r.digest==="string"&&/^[a-f0-9]{64}$/.test(r.digest);
}
function validRef(r:unknown):r is EvidenceRef{
 return fields(r,"source","revision","id")&&token(r.source)&&token(r.revision)&&token(r.id);
}
const copy=<T>(x:T):T=>JSON.parse(JSON.stringify(x));
const key=(a:Atom)=>JSON.stringify([a.relation,a.args]);
function fact(f:Fact){
 if(!f)throw Error("Invalid fact");
 const keys=["id","source","revision","atom","negative"];
 if(Object.hasOwn(f,"span")){
  if(!token(f.span))throw Error("Invalid source span");
  keys.push("span");
 }
 if(!fields(f,...keys)||![f.id,f.source,f.revision].every(token)||typeof f.negative!=="boolean")throw Error("Invalid fact");
 atom(f.atom);
}
function lesson(l:Lesson){if(!fields(l,"id","positive","before","after")||!token(l.id)||typeof l.positive!=="boolean")throw Error("Invalid lesson");atom(l.before);atom(l.after);}
export interface LocalStore {load():Promise<Snapshot|null>;save(next:Snapshot):Promise<void>}
// Host must supply an atomic, isolated durable store. Single writer per store.
export { Genesis } from "./genesis.ts";
export class Compiler {
 // Induce variable mappings from distinct labelled examples, never activate them.
 propose(examples:Lesson[]):Rule[]{
  if(!list(examples,512))throw Error("Lesson budget");
  examples.forEach(lesson);
  const groups=new Map<string,Lesson[]>();
  for(const l of examples.filter(x=>x.positive)){
   const k=JSON.stringify([l.before.relation,l.before.args.length,l.after.relation,l.after.args.length]);
   const g=groups.get(k)??[];g.push(l);groups.set(k,g);
  }
  const rules:Rule[]=[];
  for(const g of groups.values()){
   if(new Set(g.map(x=>key(x.before))).size<3)continue;
   const a=g[0],mapping=a.after.args.map((_,j)=>a.before.args.map((_,i)=>i).filter(i=>g.every(l=>l.after.args[j]===l.before.args[i])));
   if(mapping.some(m=>m.length!==1))continue;
   const rule:Rule={premise:{relation:a.before.relation,args:a.before.args.map((_,i)=>"$"+i)},conclusion:{relation:a.after.relation,args:mapping.map(m=>"$"+m[0])}};
   const contradictions=(candidate:Rule)=>examples.some(l=>{
    if(l.positive)return false;
    const output=this.apply(candidate,l.before);
    return output!==null&&key(output)===key(l.after);
   });
   if(!contradictions(rule)){
    rules.push(rule);
    continue;
   }
   // Search at most four single-slot specializations and prefer the shortest encoding.
   const alternatives=a.before.args.flatMap((equals,slot)=>{
    if(!g.every(l=>l.before.args[slot]===equals))return [];
    const candidate={...rule,when:{slot,equals}};
    return contradictions(candidate)?[]:[candidate];
   }).sort((left,right)=>JSON.stringify(left.when).length-JSON.stringify(right.when).length);
   if(alternatives[0])rules.push(alternatives[0]);
  }
  return rules;
 }
 apply(r:Rule,a:Atom):Atom|null{
  atom(a);
  const validPattern=(p: unknown): p is Atom=>fields(p,"relation","args")&&token(p.relation)&&
   list(p.args,4)&&p.args.length>0&&p.args.every(v=>typeof v==="string"&&/^\$[0-3]$/.test(v));
  if(!r)throw Error("Invalid rule");
  const hasGuard=Object.hasOwn(r,"when");
  if(!fields(r,"premise","conclusion",...(hasGuard?["when"]:[]))||
     !validPattern(r.premise)||!validPattern(r.conclusion)||
     new Set(r.premise.args).size!==r.premise.args.length||
     !r.conclusion.args.every(v=>r.premise.args.includes(v)))throw Error("Invalid rule");
  if(hasGuard){
   const guard=r.when;
   if(!guard||!fields(guard,"slot","equals")||!Number.isInteger(guard.slot)||
      guard.slot<0||guard.slot>=r.premise.args.length||!token(guard.equals))throw Error("Invalid rule guard");
   if(a.args[guard.slot]!==guard.equals)return null;
  }
  if(a.relation!==r.premise.relation||a.args.length!==r.premise.args.length)return null;
  const out=r.conclusion.args.map(v=>a.args[r.premise.args.indexOf(v)]);
  return out.every(token)?{relation:r.conclusion.relation,args:out}:null;
 }
}
export class MindBotV2 {
 private state:Snapshot={version:1,facts:[],lessons:[]};
 private busy=false;
 private gaps=new Map<string,number>();
 private epoch=0;
 private mentor?: (a:Atom,signal:AbortSignal)=>Promise<Lesson[]>;
 private teaching?:AbortController;
 readonly compiler=new Compiler();
 private readonly store:LocalStore;
 constructor(store:LocalStore){this.store=store;}
 async open(){if(this.busy)throw Error("Busy");this.busy=true;try{const s=await this.store.load();if(s)this.validate(s);this.state=s?copy(s):{version:1,facts:[],lessons:[]};this.gaps.clear();}finally{this.busy=false;}}
 private validate(s:Snapshot){
  if(!s||s.version!==1||!list(s.facts,8192)||!list(s.lessons,512))throw Error("Snapshot bounds");
  s.facts.forEach(fact);s.lessons.forEach(lesson);
  const revisions=s.revisions??[];
  if(!list(revisions,8192)||!revisions.every(validRevision)||
     new Set(revisions.map(revisionKey)).size!==revisions.length)throw Error("Invalid revision history");
  if(s.dependencies!==undefined){
   if(!s.dependencies||!fields(s.dependencies,...Object.keys(s.dependencies)))throw Error("Invalid dependency index");
   const refs=new Set(s.facts.map(evidenceKey)),lessons=new Set(s.lessons.map(l=>l.id));
   for(const [id,parents] of Object.entries(s.dependencies)){
    if(!lessons.has(id)||!list(parents,32)||!parents.length||
       !parents.every(p=>validRef(p)&&refs.has(evidenceKey(p))))throw Error("Invalid lesson dependencies");
   }
  }
  if(s.language!==undefined)validateLanguageState(s.language);
  if(new Set(s.facts.map(f=>f.id)).size!==s.facts.length||new Set(s.lessons.map(l=>l.id)).size!==s.lessons.length)throw Error("Duplicate identity");
 }
 private async change(fn:(s:Snapshot)=>void){if(this.busy)throw Error("Busy");this.busy=true;try{const next=copy(this.state);fn(next);this.validate(next);await this.store.save(copy(next));this.state=next;}finally{this.busy=false;}}
 async study(facts:Fact[]){if(!list(facts,512))throw Error("Study budget");facts.forEach(fact);await this.change(s=>{
  if(facts.some(f=>s.revisions?.some(r=>r.source===f.source)))throw Error("Use revision replacement for managed sources");
  s.facts.push(...copy(facts));
 });}
 private removeSource(s:Snapshot,source:string){
  s.facts=s.facts.filter(f=>f.source!==source);
  /* Language evidence, consolidated words and readings from the source go too; the rest is read again. */
  if(s.language){forgetLanguageSource(s.language,source);interpretAll(s.language);this.syncLanguageFacts(s);}
  if(!s.dependencies)return;
  const removed=new Set(Object.entries(s.dependencies).filter(([,refs])=>refs.some(r=>r.source===source)).map(([id])=>id));
  s.lessons=s.lessons.filter(l=>!removed.has(l.id));
  for(const id of removed)delete s.dependencies[id];
 }
 async replaceSource(revision:SourceRevision,facts:Fact[]){
  if(!validRevision(revision)||!list(facts,512))throw Error("Invalid source revision");
  for(const f of facts){
   fact(f);
   if(revisionKey(f)!==revisionKey(revision))throw Error("Evidence outside source revision");
  }
  await this.change(s=>{
   const history=s.revisions??=[];
   if(history.some(r=>revisionKey(r)===revisionKey(revision)))throw Error("Source revision already used");
   this.removeSource(s,revision.source);
   history.push(copy(revision));
   s.facts.push(...copy(facts));
  });
 }
 async clear(){
  await this.change(s=>{
   s.facts=[];s.lessons=[];delete s.dependencies;delete s.revisions;delete s.language;
  });
  this.gaps.clear();
  this.setMentor();
 }
 async forget(source:string){
  if(!token(source))throw Error("Invalid source");
  await this.change(s=>this.removeSource(s,source));
 }
 async practice(l:Lesson,dependencies:EvidenceRef[]=[]){
  lesson(l);
  if(!list(dependencies,32)||!dependencies.every(validRef))throw Error("Invalid dependencies");
  await this.change(s=>{
   s.lessons.push(copy(l));
   if(dependencies.length)s.dependencies={...s.dependencies,[l.id]:copy(dependencies)};
  });
 }
 candidates(){return this.compiler.propose(this.state.lessons);}
 private report(a:Atom){
  atom(a);const matches=this.state.facts.filter(f=>key(f.atom)===key(a)),p=matches.some(f=>!f.negative),n=matches.some(f=>f.negative);
  const state=p&&n?"conflicting":p?"positive-support":n?"negative-support":"unknown";
  return {state,proof:matches.map(f=>f.id),evidence:matches.map(({id,source,revision,negative,span})=>({id,source,revision,negative,...(span===undefined?{}:{span})}))};
 }
 explainTaxonomy(a:Atom){return taxonomyProof(a,this.state.facts);}
 verifyTaxonomy(proof:TaxonomyProof){return verifyTaxonomyProof(proof,this.state.facts);}
 inspectReport(a:Atom){return this.report(a);}
 query(a:Atom){
  const result=this.report(a);
  if(result.state==="unknown"){
   const k=key(a);
   if(this.gaps.has(k)||this.gaps.size<256)this.gaps.set(k,Math.min(1000,(this.gaps.get(k)??0)+1));
  }
  return result;
 }
 verifyReport(a:Atom,reference:EvidenceRef,negative:boolean){
  atom(a);
  return validRef(reference)&&typeof negative==="boolean"&&this.state.facts.some(f=>
   evidenceKey(f)===evidenceKey(reference)&&key(f.atom)===key(a)&&f.negative===negative);
 }
 // Academy preview: hypotheses are never ordinary evidence.
 preview(a:Atom){atom(a);return this.candidates().map(r=>this.compiler.apply(r,a)).filter((x):x is Atom=>x!==null);}
 explainCandidates(premise:Atom):CandidateProof[]{
  const report=this.report(premise);
  if(report.state!=="positive-support")return [];
  const {id,source,revision}=report.evidence[0];
  return this.candidates().flatMap(rule=>{
   const conclusion=this.compiler.apply(rule,premise);
   if(!conclusion)return [];
   const state=this.report(conclusion).state;
   return state==="negative-support"||state==="conflicting"?[]:
    [{premise:copy(premise),conclusion,rule,evidence:{id,source,revision}}];
  });
 }
 verifyCandidate(proof:CandidateProof):boolean{
  try{
   if(!fields(proof,"premise","conclusion","rule","evidence"))return false;
   atom(proof.conclusion);
   const result=this.compiler.apply(proof.rule,proof.premise);
   if(!result||key(result)!==key(proof.conclusion)||
      !this.verifyReport(proof.premise,proof.evidence,false))return false;
   const state=this.report(proof.conclusion).state;
   return state!=="negative-support"&&state!=="conflicting"&&
    this.report(proof.premise).state==="positive-support"&&this.candidates().some(r=>
     key(r.premise)===key(proof.rule.premise)&&key(r.conclusion)===key(proof.rule.conclusion)&&
     r.when?.slot===proof.rule.when?.slot&&r.when?.equals===proof.rule.when?.equals);
  }catch{return false;}
 }
 // Language (phase 7). Observations are evidence; readings of unlabelled text become ordinary facts over concept
 // identities, so a statement read in one language answers a question asked in another. Hedged statements stay
 // in the language layer and are never facts.
 private syncLanguageFacts(s:Snapshot){
  const l=s.language;if(!l)return;
  s.facts=s.facts.filter(f=>!f.id.startsWith("lang-"));
  const managed=new Map((s.revisions??[]).map(r=>[r.source,r.revision]));
  for(const d of l.derivations){
   if(d.modality!=="asserted"||!d.fact||s.facts.length>=8192)continue;
   if(managed.has(d.source)&&managed.get(d.source)!==d.revision)continue;
   s.facts.push({id:d.fact,source:d.source,revision:d.revision,atom:copy(d.atom),negative:d.negative});
  }
 }
 private language(s:Snapshot){return s.language??=emptyLanguageState();}
 async learnLanguage(observations:LanguageObservation[]){
  if(!list(observations,512)||!observations.every(validObservation))throw Error("Invalid language evidence");
  await this.change(s=>{
   const l=this.language(s),ids=new Set(l.observations.map(o=>o.id));
   const latest=new Map((s.revisions??[]).map(r=>[r.source,r.revision]));
   for(const o of observations){
    if(ids.has(o.id))throw Error("Duplicate language evidence");
    if(latest.has(o.ref.source)&&latest.get(o.ref.source)!==o.ref.revision)throw Error("Evidence outside source revision");
    ids.add(o.id);
   }
   if(l.observations.length+observations.length>6000)throw Error("Language memory full");
   l.observations.push(...copy(observations));l.clock++;
   interpretAll(l);this.syncLanguageFacts(s);
  });
 }
 /** A correction: the word means this concept (and, if given, not the one it was read as). */
 async correctWord(lang:string,form:string,concept:string,ref:{source:string;revision:string;span:string},wrong?:string){
  const id=(c:string,n:boolean)=>"fix-"+[lang,form,c,String(n),ref.source,ref.revision,ref.span].map(encodeURIComponent).join(".").slice(0,120);
  const out:LanguageObservation[]=[{id:id(concept,false),kind:"gloss",ref,origin:"correction",lang,form,concept,negative:false}];
  if(wrong!==undefined)out.push({id:id(wrong,true),kind:"gloss",ref,origin:"correction",lang,form,concept:wrong,negative:true});
  await this.learnLanguage(out);
 }
 /** Keep what is qualified, with its sources, then let go of the source's raw text. */
 async closeLanguageSource(source:string){
  if(!token(source))throw Error("Invalid source");
  await this.change(s=>{const l=this.language(s);consolidate(l);closeLanguageBook(l,source);l.clock++;interpretAll(l);this.syncLanguageFacts(s);});
 }
 async consolidateLanguage(){let added=0;await this.change(s=>{added=consolidate(this.language(s));this.language(s).clock++;});return added;}
 /** For the Language Academy: bounded edits to curricula, practice and review state, validated like any change. */
 async changeLanguage(fn:(l:LanguageState)=>void){await this.change(s=>{fn(this.language(s));interpretAll(this.language(s));this.syncLanguageFacts(s);});}
 languageSnapshot():LanguageState{return copy(this.state.language??emptyLanguageState());}
 read(text:string,lang?:string){
  if(typeof text!=="string"||!text.length||text.length>1024)throw Error("Invalid text");
  return modelOf(this.state.language??emptyLanguageState()).parse(text,{...(lang?{lang}:{}),record:false});
 }
 say(meaning:LangMeaning,lang:string){
  if(!validMeaning(meaning))throw Error("Invalid meaning");
  return modelOf(this.state.language??emptyLanguageState()).realize(meaning,lang);
 }
 /** Answer a question asked in any acquired language from evidence learned in any language. */
 ask(text:string,replyIn?:string){
  const read=this.read(text);
  if(read.state!=="parsed")return {state:"not-understood" as const,read};
  const a=atomOf(read.meaning);
  if(!a)return {state:"not-understood" as const,read};
  const report=this.query(a);
  const lang=replyIn??read.lang;
  const base:LangMeaning={predicate:read.meaning.predicate,roles:read.meaning.roles,polarity:"positive",modality:"asserted",act:"state"};
  const hedge=(this.state.language?.derivations??[]).find(d=>d.modality==="possible"&&key(d.atom)===key(a));
  const meaning:LangMeaning|undefined=report.state==="positive-support"?base:report.state==="negative-support"?{...base,polarity:"negative"}:
   report.state==="unknown"&&hedge?{...base,modality:"possible",polarity:hedge.negative?"negative":"positive"}:undefined;
  const reply=meaning?this.say(meaning,lang):undefined;
  return {state:report.state==="unknown"&&hedge?"possible" as const:report.state,read,report,...(reply?.state==="realized"?{reply:reply.text}:{}),lang};
 }
 languageCompetence(lang:string,ocrModels:string[]=[]){return assessCompetence(this.state.language??emptyLanguageState(),lang,ocrModels);}
 languageGaps(){return copy(this.state.language?.gaps??[]);}
 exportSnapshot():Snapshot{return copy(this.state);}
 nextGap(){return [...this.gaps.entries()].sort((a,b)=>b[1]-a[1])[0]?.[0]??null;}
 setMentor(provider?: (a:Atom,signal:AbortSignal)=>Promise<Lesson[]>){
  if(provider!==undefined&&typeof provider!=="function")throw Error("Invalid teacher");
  this.epoch++;
  this.teaching?.abort();
  this.mentor=provider;
 }
 async requestLesson(a:Atom,timeoutMs=5000){
  atom(a);
  if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>30000)throw Error("Invalid teacher timeout");
  const provider=this.mentor,epoch=this.epoch;
  if(!provider)return [];
  if(this.teaching)throw Error("Teacher busy");
  const callbackInput=copy(a);
  const controller=new AbortController();
  this.teaching=controller;
  const timer=setTimeout(()=>controller.abort(),timeoutMs);
  try{
   const aborted=new Promise<never>((_,reject)=>{
    controller.signal.addEventListener("abort",()=>reject(Error("Teacher canceled or timed out")),{once:true});
   });
   const result=await Promise.race([Promise.resolve().then(()=>{
    controller.signal.throwIfAborted();
    return provider(callbackInput,controller.signal);
   }),aborted]);
   if(epoch!==this.epoch)return [];
   if(!list(result,32))throw Error("Teacher budget");
   result.forEach(lesson);
   return copy(result);
  }catch(error){
   if(epoch!==this.epoch)return [];
   throw error;
  }finally{
   clearTimeout(timer);
   this.teaching=undefined;
  }
 }
 // Teacher proposals require explicit practice ingestion; no automatic trust or execution.
}
