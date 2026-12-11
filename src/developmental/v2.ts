import { inferMeaning } from "./meaning-inference.ts";
import { assess as assessEvidence, type AssessOptions } from "./truth.ts";
import { realizeMeaning } from "./realization.ts";
import { Growth, type Act } from "./growth.ts";
import { assessCalibration } from "./calibration.ts";
import { resolveIdentity } from "./identity.ts";
import { learnProcedure } from "./procedure.ts";
import { factMeaning, meaningKey } from "./evidence.ts";
import { learnConstructions, matchConstruction, renderQuestion } from "./constructions.ts";
import { induceClause, type ClauseExample, deriveClause, validateClause, type Clause } from "./clauses.ts";
import { Cortex, type CurriculumItem, type CurriculumRecord } from "./cortex.ts";
// Experimental V2 vertical slice. No production entrypoint or external I/O.
import { fields, identifier as token, list, validateMeaning, type Meaning, validateAtom as atom, type Atom } from "./mir.ts";
import { taxonomyProof, verifyTaxonomyProof, type TaxonomyProof } from "./taxonomy.ts";
import { assessCompetence, atomOf, closeLanguageBook, consolidate, emptyLanguageState, forgetLanguageSource, hashString, interpretAll, languageBudget as defaultLanguageBudget, mergeLanguageBudget, modelOf,
 validateLanguageState, validMeaning, validObservation, type LangMeaning, type LanguageBudget, type LanguageObservation, type LanguageState } from "./language.ts";
export type { Atom } from "./mir.ts";
export type Rule={premise:Atom;conclusion:Atom;when?:{slot:number;equals:string}};
export type Lesson={id:string;positive:boolean;before:Atom;after:Atom};
export type Provenance = { extractionConfidence?: number; authority?: string; origin: string; observedAt: number; extraction: "manual" | "adapter"; scope: string };
export type Fact={provenance?:Provenance;id:string;source:string;revision:string;atom:Atom;negative:boolean;span?:string};
export type SourceRevision={source:string;revision:string;digest:string};
export type EvidenceRef={source:string;revision:string;id:string};
export type CandidateProof={premise:Atom;conclusion:Atom;rule:Rule;evidence:EvidenceRef};
type Review = { lessonId: string; attempts: number; streak: number; due: number };
type SemanticRecord = EvidenceRef & { meaning: Meaning; span?: string };
/* A record may carry the span of its original source, so evidence can point back to it. */
const semanticFields = (r: SemanticRecord) => ["id", "source", "revision", "meaning", ...(Object.hasOwn(r, "span") ? ["span"] : [])];
const validSpan = (r: SemanticRecord) => !Object.hasOwn(r, "span") || token(r.span);
type Preference = {scope: string; name: string; value: string};
type ArchivedRevision = { clauses?: ClauseRecord[]; revision: SourceRevision; facts: Fact[]; meanings: SemanticRecord[] };
type ClauseRecord = EvidenceRef & { clause: Clause };
type StudyGap = { question: Atom; count: number };
export type Snapshot={forgotten?:string[];studyGaps?:StudyGap[];clauses?:ClauseRecord[];archive?:ArchivedRevision[];preferences?:Preference[];curriculum?:CurriculumRecord[];meanings?:SemanticRecord[];reviews?:Review[];version:1;facts:Fact[];lessons:Lesson[];revisions?:SourceRevision[];dependencies?:Record<string,EvidenceRef[]>;language?:LanguageState};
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
/* Facts by atom, built once per facts list. Every change makes a new list, so a list's index never goes stale. */
const factIndex=new WeakMap<Fact[],Map<string,Fact[]>>();
function factsAbout(facts:Fact[],a:Atom):Fact[]{
 let index=factIndex.get(facts);
 if(!index){
  index=new Map();
  for(const f of facts){const k=key(f.atom),rows=index.get(k);if(rows)rows.push(f);else index.set(k,[f]);}
  factIndex.set(facts,index);
 }
 return index.get(key(a))??[];
}
function fact(f:Fact){
 if(!f)throw Error("Invalid fact");
 const keys=["id","source","revision","atom","negative"];
 if (Object.hasOwn(f, "provenance")) {
  const record = f.provenance;
  if (!record || !fields(record, "origin", "observedAt", "extraction", "scope",
      ...(Object.hasOwn(record,"authority") ? ["authority"] : []),
      ...(Object.hasOwn(record,"extractionConfidence") ? ["extractionConfidence"] : [])) ||
      (Object.hasOwn(record,"authority") && !token(record.authority)) ||
      (Object.hasOwn(record,"extractionConfidence") && (typeof record.extractionConfidence !== "number" ||
        !Number.isFinite(record.extractionConfidence) || record.extractionConfidence < 0 || record.extractionConfidence > 1)) ||
      !token(record.origin) || !token(record.scope) || !Number.isSafeInteger(record.observedAt) ||
      record.observedAt < 0 || !["manual", "adapter"].includes(record.extraction)) throw Error("Invalid fact provenance");
  keys.push("provenance");
 }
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
 private store:LocalStore;
 constructor(store:LocalStore){this.store=store;}
 /** Keeps facts in the MindBot's one fact table (src/fact-table.ts) from now on: `wrap` gets the store this engine
  *  was made with and gives the store to use instead (developmental/fact-store.ts). Once per engine; the facts it
  *  holds now go with the next save. Whether the store was wrapped by this call. */
 useFacts(wrap:(inner:LocalStore)=>LocalStore):boolean{if(this.factsWrapped)return false;this.store=wrap(this.store);this.factsWrapped=true;return true;}
 private factsWrapped=false;
 /* the ledger of sources (src/lifecycle.ts), when the MindBot gave one: the store of record for tombstones, read
    through by forgotten() and written by forget(); the snapshot's own list stays as the copy a backup carries */
 private ledger?:{has(source:string):boolean;add(source:string):void};
 /** Reads (and writes) tombstones through the MindBot's ledger of sources (lifecycle.ts). */
 useLedger(view:{has(source:string):boolean;add(source:string):void}|undefined){this.ledger=view;}
 async open(){if(this.busy)throw Error("Busy");this.busy=true;try{const s=await this.store.load();if(s)this.validate(s);this.state=s?copy(s):{version:1,facts:[],lessons:[]};this.gaps.clear();}finally{this.busy=false;}}
 private validate(s:Snapshot){
  if(!s||s.version!==1||!list(s.facts,8192)||!list(s.lessons,512))throw Error("Snapshot bounds");
  if (s.preferences !== undefined) {
   const names = new Set<string>();
   if (!list(s.preferences, 128)) throw Error("Preference budget");
   for (const entry of s.preferences) {
    if (!fields(entry, "scope", "name", "value") || ![entry.scope, entry.name, entry.value].every(token)) throw Error("Invalid preference");
    const id = JSON.stringify([entry.scope, entry.name]);
    if (names.has(id)) throw Error("Duplicate preference");
    names.add(id);
   }
  }
  if (s.forgotten !== undefined && (!list(s.forgotten, 4096) || !s.forgotten.every(token) || new Set(s.forgotten).size !== s.forgotten.length)) throw Error("Invalid forgotten sources");
  if (s.curriculum !== undefined) new Cortex().restore(s.curriculum);
  s.facts.forEach(fact);s.lessons.forEach(lesson);
  if (s.reviews !== undefined) {
   const ids = new Set(s.lessons.map(item => item.id));
   if (!list(s.reviews, 512) || !s.reviews.every(review =>
    fields(review, "lessonId", "attempts", "streak", "due") && ids.delete(review.lessonId) &&
    [review.attempts, review.streak, review.due].every(n => Number.isSafeInteger(n) && n >= 0) &&
    review.attempts > 0 && review.streak <= review.attempts)) throw Error("Invalid practice history");
  }
  const revisions=s.revisions??[];
  if(!list(revisions,8192)||!revisions.every(validRevision)||
     new Set(revisions.map(revisionKey)).size!==revisions.length)throw Error("Invalid revision history");
  if (s.studyGaps !== undefined) {
   if (!list(s.studyGaps, 256)) throw Error("Study gap budget");
   const known = new Set<string>();
   for (const gap of s.studyGaps) {
    if (!fields(gap, "question", "count") || !Number.isInteger(gap.count) || gap.count < 1 || gap.count > 1000) throw Error("Invalid study gap");
    atom(gap.question);
    const id = key(gap.question);
    if (known.has(id)) throw Error("Duplicate study gap");
    known.add(id);
   }
  }
  if (s.clauses !== undefined) {
   if (!list(s.clauses, 128)) throw Error("Clause budget");
   const refs = new Set(s.facts.map(evidenceKey)), unique = new Set<string>();
   for (const row of s.clauses) {
    if (!fields(row, "id", "revision", "source", "clause") || !refs.has(evidenceKey(row)) ||
        unique.has(evidenceKey(row))) throw Error("Invalid clause evidence");
    validateClause(row.clause);
    unique.add(evidenceKey(row));
   }
  }
  if (s.archive !== undefined) {
   if (!list(s.archive, 128)) throw Error("Revision archive budget");
   const known = new Map(revisions.map(r => [revisionKey(r), r.digest]));
   const unique = new Set<string>();
   for (const entry of s.archive) {
    if (!fields(entry, "revision", "facts", "meanings", ...(Object.hasOwn(entry,"clauses") ? ["clauses"] : [])) || !validRevision(entry.revision) ||
        !list(entry.facts, 512) || !list(entry.meanings, 512)) throw Error("Invalid archived revision");
    const ref = revisionKey(entry.revision);
    if (known.get(ref) !== entry.revision.digest || unique.has(ref)) throw Error("Invalid archived identity");
    unique.add(ref);
    for (const f of entry.facts) {
     fact(f);
     if (revisionKey(f) !== ref) throw Error("Invalid archived fact");
    }
    if (entry.clauses !== undefined) {
     const refs = new Set(entry.facts.map(evidenceKey));
     if (!list(entry.clauses,128)) throw Error("Invalid archived clauses");
     for (const row of entry.clauses) {
      if (!fields(row,"id","source","revision","clause") || !refs.delete(evidenceKey(row))) throw Error("Invalid archived clause reference");
      validateClause(row.clause);
     }
    }
    for (const m of entry.meanings) {
     if (!fields(m, ...semanticFields(m)) || !validSpan(m) || !token(m.id) || revisionKey(m) !== ref ||
         !validateMeaning(m.meaning)) throw Error("Invalid archived meaning");
    }
   }
  }
  if (s.meanings !== undefined) {
   const known = new Set(revisions.map(revisionKey));
   const ids = new Set<string>();
   if (!list(s.meanings, 8192)) throw Error("Semantic memory budget");
   for (const record of s.meanings) {
    if (!fields(record, ...semanticFields(record)) || !validSpan(record) || !token(record.id) ||
        !token(record.source) || !token(record.revision) || !known.has(revisionKey(record)) ||
        !validateMeaning(record.meaning) || ids.has(evidenceKey(record))) throw Error("Invalid semantic record");
    ids.add(evidenceKey(record));
   }
  }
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
  if(s.forgotten){const again=new Set(facts.map(f=>f.source));s.forgotten=s.forgotten.filter(x=>!again.has(x));if(!s.forgotten.length)delete s.forgotten;}
  s.facts.push(...copy(facts));
 });}
 private removeSource(s:Snapshot,source:string){
  s.facts=s.facts.filter(f=>f.source!==source);
  if (s.clauses) s.clauses = s.clauses.filter(record => record.source !== source);
  if (s.meanings) s.meanings = s.meanings.filter(record => record.source !== source);
  /* Language evidence, consolidated words and readings from the source go too; the rest is read again. */
  if(s.language){forgetLanguageSource(s.language,source);interpretAll(s.language,this.languageBudget());this.syncLanguageFacts(s);}
  if(!s.dependencies)return;
  const removed=new Set(Object.entries(s.dependencies).filter(([,refs])=>refs.some(r=>r.source===source)).map(([id])=>id));
  s.lessons=s.lessons.filter(l=>!removed.has(l.id));
  if (s.reviews) s.reviews = s.reviews.filter(review => !removed.has(review.lessonId));
  for(const id of removed)delete s.dependencies[id];
 }
 async replaceSource(revision:SourceRevision,facts:Fact[], meanings: SemanticRecord[] = [], curriculumItem?: string, clauses: ClauseRecord[] = []){
  if(!validRevision(revision)||!list(facts,512))throw Error("Invalid source revision");
  if (!list(clauses,128) || clauses.some(c => !c || revisionKey(c) !== revisionKey(revision))) throw Error("Invalid source clauses");
  if (!list(meanings, 512) || !meanings.every(record => record && revisionKey(record) === revisionKey(revision))) throw Error("Invalid source meanings");
  for(const f of facts){
   fact(f);
   if(revisionKey(f)!==revisionKey(revision))throw Error("Evidence outside source revision");
  }
  await this.change(s=>{
   /* Studying a forgotten source again on purpose lifts its tombstone. */
   if(s.forgotten){s.forgotten=s.forgotten.filter(x=>x!==revision.source);if(!s.forgotten.length)delete s.forgotten;}
   const history=s.revisions??=[];
   if(history.some(r=>revisionKey(r)===revisionKey(revision)))throw Error("Source revision already used");
   const oldFacts = s.facts.filter(f => f.source === revision.source);
   const oldMeanings = (s.meanings ?? []).filter(m => m.source === revision.source);
   const witness = oldFacts[0] ?? oldMeanings[0];
   const previous = witness && history.find(r => revisionKey(r) === revisionKey(witness));
   if (previous) {
    const archive = s.archive ??= [];
    const oldClauses = s.clauses?.filter(c => c.source === revision.source) ?? [];
    archive.push({ revision: previous, facts: oldFacts, meanings: oldMeanings, ...(oldClauses.length ? {clauses:oldClauses} : {}) });
    if (archive.length > 128) archive.shift();
   }
   this.removeSource(s,revision.source);
   if (curriculumItem !== undefined) {
    const queue = s.curriculum ?? [];
    const item = queue.find(entry => entry.item.id === curriculumItem);
    if (!item || curriculumItem !== revision.source || item.studied || item.attempts >= 3 ||
        !item.item.prerequisites.every(id => queue.some(entry => entry.item.id === id && entry.studied))) {
     throw Error("Curriculum item unavailable");
    }
    item.attempts++;
    item.studied = facts.length + meanings.length > 0;
   }
   history.push(copy(revision));
   if (clauses.length) (s.clauses ??= []).push(...copy(clauses));
   if (meanings.length) (s.meanings ??= []).push(...copy(meanings));
   for (const f of facts) {
    if (f.atom.relation !== "practice-transition" || f.atom.args.length !== 3) continue;
    const [entity,before,after] = f.atom.args;
    const example = {id:f.id, positive:!f.negative,before:{relation:before,args:[entity]},after:{relation:after,args:[entity]}};
    s.lessons.push(example);
    s.dependencies = {...s.dependencies,[example.id]:[{source:f.source,revision:f.revision,id:f.id}]};
   }
   s.facts.push(...copy(facts));
  });
 }
 async restoreRevision(source: string, archived: string, newRevision: string) {
  if (![source, archived, newRevision].every(token)) throw Error("Invalid revision identity");
  const entry = this.state.archive?.find(a => a.revision.source === source && a.revision.revision === archived);
  if (!entry) throw Error("Archived revision unavailable");
  await this.replaceSource({ ...entry.revision, revision: newRevision },
   entry.facts.map(f => ({ ...f, revision: newRevision })),
   entry.meanings.map(record => ({ ...record, revision: newRevision })), undefined,
   entry.clauses?.map(row => ({...row,revision:newRevision})));
 }
 async clear(){
  await this.change(s=>{
   s.facts=[];s.lessons=[];delete s.dependencies;delete s.revisions;delete s.reviews;delete s.meanings;delete s.curriculum;delete s.preferences;delete s.archive;delete s.clauses;delete s.studyGaps;delete s.language;
  });
  this.gaps.clear();
  this.setMentor();
 }
 async forget(source:string){
  if(!token(source))throw Error("Invalid source");
  await this.change(s=>{
   this.purge(s,source);
   /* A tombstone, so a backup or import made before the forget cannot bring the source back silently. */
   const gone=(s.forgotten??=[]).filter(x=>x!==source);
   gone.push(source);
   s.forgotten=gone.slice(-4096);
  });
  this.ledger?.add(source);
 }
 /** Takes out everything learned from a source without a tombstone: for a document that changed, before its new
  *  version is learned (lifecycle.ts). */
 async retract(source:string){if(!token(source))throw Error("Invalid source");if(!this.holds(source))return;await this.change(s=>this.purge(s,source));}
 /** Every source anything is known from now (facts, meanings, clauses, language evidence). */
 sources():string[]{const s=this.state;return [...new Set([...s.facts.map(f=>f.source),...(s.meanings??[]).map(m=>m.source),...(s.clauses??[]).map(c=>c.source),...(s.language?.observations??[]).map(o=>o.ref.source)])];}
 private purge(s:Snapshot,source:string){
  {
   this.removeSource(s,source);
   if (s.archive) s.archive = s.archive.filter(entry => entry.revision.source !== source);
   if (s.curriculum) {
    const removed = new Set([source]);
    for (let size = -1; size !== removed.size;) {
     size = removed.size;
     for (const entry of s.curriculum) {
      if (entry.item.prerequisites.some(id => removed.has(id))) removed.add(entry.item.id);
     }
    }
    s.curriculum = s.curriculum.filter(entry => !removed.has(entry.item.id));
   }
  }
 }
 /** A copy of everything learned, with a checksum, for backup or moving to another device. */
 exportMemory(){
  const snapshot=copy(this.state);
  return {format:"mindbot-memory" as const,version:1 as const,checksum:hashString(JSON.stringify(snapshot)),snapshot};
 }
 /** Restore a backup made by exportMemory. It replaces what is in memory. Sources forgotten here, or in the backup,
  *  stay forgotten: their facts, meanings and language evidence are dropped from what is restored. */
 async importMemory(bundle:{format:string;version:number;checksum:string;snapshot:Snapshot}){
  if(!bundle||bundle.format!=="mindbot-memory"||bundle.version!==1||typeof bundle.checksum!=="string")throw Error("Not a MindBot memory backup");
  if(hashString(JSON.stringify(bundle.snapshot))!==bundle.checksum)throw Error("Memory backup is damaged");
  const incoming=copy(bundle.snapshot);
  this.validate(incoming);
  const ledger=this.ledger;
  const sourcesIn=new Set([...incoming.facts.map(f=>f.source),...(incoming.meanings??[]).map(m=>m.source),...(incoming.language?.observations??[]).map(o=>o.ref.source),...(incoming.archive??[]).map(e=>e.revision.source)]);
  const tombstones=[...new Set([...(this.state.forgotten??[]),...(incoming.forgotten??[]),...(ledger?[...sourcesIn].filter(x=>ledger.has(x)):[])])].slice(-4096);
  const dropped:string[]=[];
  await this.change(s=>{
   for(const k of Object.keys(s) as (keyof Snapshot)[])delete s[k];
   Object.assign(s,incoming);
   for(const source of tombstones){
    const present=s.facts.some(f=>f.source===source)||(s.meanings??[]).some(m=>m.source===source)||
     (s.language?.observations??[]).some(o=>o.ref.source===source)||
     (s.archive??[]).some(entry=>entry.revision.source===source);
    if(present){this.purge(s,source);dropped.push(source);}
   }
   if(tombstones.length)s.forgotten=tombstones;
  });
  this.gaps.clear();
  return {dropped};
 }
 /** Bounded forgetting: when there are more facts than maxFacts, forget whole sources, oldest first, never one in
  *  keep. Forgetting whole sources keeps every dependent conclusion consistent. Returns the sources forgotten. */
 async retain(policy:{maxFacts:number;keep?:readonly string[]}){
  if(!Number.isSafeInteger(policy?.maxFacts)||policy.maxFacts<0)throw Error("Invalid retention policy");
  const keep=new Set(policy.keep??[]);
  const order:string[]=[];
  for(const r of this.state.revisions??[])if(!order.includes(r.source))order.push(r.source);
  for(const f of this.state.facts)if(!order.includes(f.source))order.push(f.source);
  const count=new Map<string,number>();
  for(const f of this.state.facts)count.set(f.source,(count.get(f.source)??0)+1);
  let total=this.state.facts.length;
  const victims:string[]=[];
  for(const source of order){
   if(total<=policy.maxFacts)break;
   if(keep.has(source)||!count.get(source))continue;
   victims.push(source);
   total-=count.get(source)!;
  }
  for(const source of victims)await this.forget(source);
  return victims;
 }
 /** How strongly the reported evidence supports an atom, with independent origins counted once and old evidence
  *  counting less; abstains (uncertain) when the evidence does not settle it. */
 assess(a:Atom,options:AssessOptions={}){
  atom(a);
  return assessEvidence(factsAbout(this.state.facts,a).map(f=>({id:f.id,source:f.source,negative:f.negative,
   ...(f.provenance?{origin:f.provenance.origin,observedAt:f.provenance.observedAt,
    ...(f.provenance.authority?{authority:f.provenance.authority}:{}),
    ...(f.provenance.extractionConfidence!==undefined?{confidence:f.provenance.extractionConfidence}:{})}:{})})),options);
 }
 async practice(l:Lesson,dependencies:EvidenceRef[]=[]){
  lesson(l);
  if(!list(dependencies,32)||!dependencies.every(validRef))throw Error("Invalid dependencies");
  await this.change(s=>{
   s.lessons.push(copy(l));
   if(dependencies.length)s.dependencies={...s.dependencies,[l.id]:copy(dependencies)};
  });
 }
 preference(scope: string, name: string) {
  if (!token(scope) || !token(name)) throw Error("Invalid preference identity");
  return this.state.preferences?.find(entry => entry.scope === scope && entry.name === name)?.value;
 }
 async setPreference(scope: string, name: string, value: string | null) {
  if (!token(scope) || !token(name) || (value !== null && !token(value))) throw Error("Invalid preference");
  await this.change(state => {
   const entries = (state.preferences ?? []).filter(entry => entry.scope !== scope || entry.name !== name);
   if (value !== null) entries.push({ scope, name, value });
   state.preferences = entries;
  });
 }
 async enqueueStudy(item: CurriculumItem) {
  await this.change(state => {
   const queue = new Cortex();
   queue.restore(state.curriculum ?? []);
   queue.enqueue(item);
   state.curriculum = queue.snapshot();
  });
 }
 async registerCurriculum(items: CurriculumItem[]) {
  if (!list(items,128)) throw Error("Curriculum budget");
  await this.change(state => {
   const queue = new Cortex();
   const records = state.curriculum ?? [];
   queue.restore(records);
   const existing = new Map(records.map(entry => [entry.item.id,entry.item]));
   for (const item of items) {
    const prior = existing.get(item.id);
    if (prior) {
     if (prior.expectedBytes !== item.expectedBytes || JSON.stringify(prior.topics) !== JSON.stringify(item.topics) ||
         JSON.stringify(prior.prerequisites) !== JSON.stringify(item.prerequisites)) throw Error("Curriculum item changed");
    } else { queue.enqueue(item); existing.set(item.id,item); }
   }
   const done = new Set<string>();
   const visit = (id:string,path:Set<string>) => {
    if (done.has(id)) return;
    const item = existing.get(id);
    if (!item || path.has(id)) throw Error("Missing or cyclic curriculum prerequisite");
    path.add(id);
    for (const parent of item.prerequisites) visit(parent,path);
    path.delete(id); done.add(id);
   };
   for (const id of existing.keys()) visit(id,new Set());
   state.curriculum = queue.snapshot();
  });
 }
 async rehearse() {
  const exercise = this.nextExercise();
  if (!exercise) return null;
  const signature = key(exercise.premise);
  const dependencies = this.state.dependencies ?? {};
  const origins = new Set((dependencies[exercise.lessonId] ?? []).map(ref => ref.source));
  const training = this.state.lessons.filter(item => key(item.before) !== signature &&
   !(dependencies[item.id] ?? []).some(ref => origins.has(ref.source)));
  const proposals = this.compiler.propose(training).map(rule => this.compiler.apply(rule,exercise.premise));
  const hit = proposals.some(output => output && key(output) === key(exercise.proposed));
  if (!hit) {
   await this.change(state => {
    const reviews = state.reviews ??= [];
    const prior = reviews.find(item => item.lessonId === exercise.lessonId);
    const deferred = {lessonId:exercise.lessonId,attempts:(prior?.attempts ?? 0)+1,streak:0,due:Date.now()+60000};
    if (prior) Object.assign(prior,deferred);
    else reviews.push(deferred);
   });
   return {exercise:exercise.lessonId,outcome:"abstained"};
  }
  const grade = await this.gradeExercise(exercise.lessonId,true);
  return {exercise:exercise.lessonId,outcome:grade.correct ? "matched" : "counterexample"};
 }
 async recordFailedStudy(id: string) {
  if (!token(id)) throw Error("Invalid study identity");
  await this.change(state => {
   const entry = state.curriculum?.find(row => row.item.id === id);
   if (entry && !entry.studied && entry.attempts < 3) entry.attempts++;
  });
 }
 nextStudy(topic: string | null, maxBytes: number) {
  const queue = new Cortex();
  queue.restore(this.state.curriculum ?? []);
  return queue.next(topic, maxBytes);
 }
 nextExercise(now = Date.now()) {
  if (!Number.isSafeInteger(now) || now < 0) throw Error("Invalid review time");
  const history = new Map(this.state.reviews?.map(review => [review.lessonId, review]));
  const due = this.state.lessons.filter(item => (history.get(item.id)?.due ?? 0) <= now);
  due.sort((a, b) => (history.get(a.id)?.due ?? 0) - (history.get(b.id)?.due ?? 0) || a.id.localeCompare(b.id));
  const item = due[0];
  return item ? copy({ lessonId: item.id, premise: item.before, proposed: item.after }) : null;
 }
 async gradeExercise(lessonId: string, accepts: boolean) {
  if (!token(lessonId) || typeof accepts !== "boolean") throw Error("Invalid exercise response");
  let correct = false;
  await this.change(state => {
   const item = state.lessons.find(example => example.id === lessonId);
   if (!item) throw Error("Exercise withdrawn");
   const reviews = state.reviews ??= [];
   const previous = reviews.find(review => review.lessonId === lessonId);
   const now = Date.now();
   if (previous && previous.due > now) throw Error("Exercise is not due");
   correct = accepts === item.positive;
   const streak = correct ? (previous?.streak ?? 0) + 1 : 0;
   const delay = correct ? 86400000 * 2 ** Math.min(streak - 1, 6) : 60000;
   const updated = { lessonId, streak, attempts: (previous?.attempts ?? 0) + 1, due: now + delay };
   if (previous) Object.assign(previous, updated);
   else reviews.push(updated);
  });
  return { correct };
 }
 candidates(){return this.compiler.propose(this.state.lessons);}
 private report(a:Atom){
  atom(a);const matches=factsAbout(this.state.facts,a),p=matches.some(f=>!f.negative),n=matches.some(f=>f.negative);
  const state=p&&n?"conflicting":p?"positive-support":n?"negative-support":"unknown";
  return {state,proof:matches.map(f=>f.id),evidence:matches.map(({id,source,revision,negative,span})=>({id,source,revision,negative,...(span===undefined?{}:{span})}))};
 }
 resolveConstruction(text: string, scope: string): Atom | undefined {
  if (typeof text !== "string" || text.length > 256 || !token(scope)) return undefined;
  const words = text.trim().toLowerCase().replace(/\?$/, "").split(/\s+/);
  if (words.length > 32) return undefined;
  let answer: Atom | undefined;
  const blocked = new Set(this.state.facts.filter(f => f.negative && f.atom.relation === "question-construction" &&
   f.provenance?.scope === scope).map(f => key(f.atom)));
  const patterns = this.state.facts.filter(f => !f.negative && f.atom.relation === "question-construction" &&
   f.provenance?.scope === scope && f.atom.args.length === 2).map(f => f.atom.args);
  for (const rule of learnConstructions(this.state.facts, scope)) patterns.push([rule.template, rule.relation]);
  for (const [template, relation] of patterns) {
   if (blocked.has(key({ relation: "question-construction", args: [template,relation] }))) continue;
   for (const parsed of matchConstruction(template,words,relation)) {
    if (answer && key(answer) !== key(parsed)) return undefined;
    answer = parsed;
   }
  }
  return answer;
 }
 phraseQuestion(meaning: Atom, scope: string) {
  atom(meaning);
  if (!token(scope)) throw Error("Invalid language scope");
  for (const rule of learnConstructions(this.state.facts, scope)) {
   if (rule.relation !== meaning.relation) continue;
   const text = renderQuestion(rule.template, meaning);
   const roundTrip = this.resolveConstruction(text, scope);
   if (roundTrip && key(roundTrip) === key(meaning)) return { text, evidence: rule.evidence };
  }
  return null;
 }
 explainMeaning(meaning: Meaning) {
  const evidence = this.inspectMeaning(meaning);
  const text = evidence.state === "positive-support" ? realizeMeaning(meaning) : null;
  const candidate = evidence.state === "unknown" && meaning.proposition.kind === "statement"
   ? inferMeaning(meaning.proposition,this.state.meanings ?? [],this.state.facts) : null;
  return {text,...evidence,candidate};
 }
 inspectMeaning(question: Meaning) {
  if (!validateMeaning(question) || question.proposition.kind !== "statement") throw Error("Expected scoped statement");
  const statement = question.proposition;
  const target = meaningKey(statement.content);
  const support: (EvidenceRef & { span?: string })[] = [], opposition: (EvidenceRef & { span?: string })[] = [];
  const consider = (ref: EvidenceRef & { span?: string }, meaning: Meaning) => {
   const p = meaning.proposition;
   if (p.kind !== "statement" || p.scope !== statement.scope || p.modality !== statement.modality ||
       meaningKey(p.content) !== target) return;
   (p.polarity === statement.polarity ? support : opposition).push({ id: ref.id, source: ref.source, revision: ref.revision, ...(ref.span === undefined ? {} : { span: ref.span }) });
  };
  for (const row of this.state.meanings ?? []) consider(row, row.meaning);
  if (statement.modality === "reported" && statement.content.kind === "relation") {
   for (const f of this.state.facts) if (f.atom.relation === statement.content.name) consider(f,factMeaning(f));
  }
  return { state: support.length ? opposition.length ? "conflicting" : "positive-support" :
    opposition.length ? "negative-support" : "unknown", support, opposition };
 }
 readMeanings(source: string) {
  if (!token(source)) throw Error("Invalid source");
  return copy((this.state.meanings ?? []).filter(record => record.source === source));
 }
 assessSource(scope: string, authority: string, since: number, cases: Parameters<typeof assessCalibration>[0]) {
  if (!token(scope) || !token(authority) || !Number.isSafeInteger(since) || since < 0) throw Error("Invalid authority scope");
  const estimates = new Map<string, {positive:boolean; negative:boolean; confidence:number|null}>();
  for (const fact of this.state.facts) {
   const meta = fact.provenance;
   if (!meta || meta.scope !== scope || meta.authority !== authority || meta.observedAt < since) continue;
   const id = key(fact.atom);
   const entry = estimates.get(id) ?? {positive:false, negative:false, confidence:null};
   if (fact.negative) entry.negative = true; else entry.positive = true;
   if (meta.extractionConfidence !== undefined) entry.confidence = Math.min(entry.confidence ?? 1,meta.extractionConfidence);
   estimates.set(id,entry);
  }
  return assessCalibration(cases,query => {
   const entry = estimates.get(key(query));
   return {state: !entry ? "unknown" : entry.negative && entry.positive ? "conflicting" :
    entry.positive ? "positive-support" : "negative-support", confidence:entry?.confidence ?? null};
  });
 }
 inspectOrigins(a: Atom, scope?: string) {
  atom(a);
  if (scope !== undefined && !token(scope)) throw Error("Invalid evidence scope");
  const origins = new Map<string, { origin: string; positive: EvidenceRef[]; negative: EvidenceRef[] }>();
  for (const fact of factsAbout(this.state.facts, a)) {
   if ((scope !== undefined && fact.provenance?.scope !== scope)) continue;
   const origin = fact.provenance?.origin ?? fact.source;
   const group = origins.get(origin) ?? { origin, positive: [], negative: [] };
   const refs = fact.negative ? group.negative : group.positive;
   refs.push({ id: fact.id, source: fact.source, revision: fact.revision });
   origins.set(origin, group);
  }
  return [...origins.values()];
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
  return validRef(reference)&&typeof negative==="boolean"&&factsAbout(this.state.facts,a).some(f=>
   evidenceKey(f)===evidenceKey(reference)&&f.negative===negative);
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
 async learnClause(evidence: EvidenceRef, examples: ClauseExample[]) {
  const candidate = induceClause(examples);
  if (candidate) await this.teachClause(evidence, candidate);
  return candidate;
 }
 async teachClause(evidence: EvidenceRef, clause: Clause) {
  if (!validRef(evidence)) throw Error("Invalid clause reference");
  validateClause(clause);
  await this.change(state => {
   const fact = state.facts.find(f => evidenceKey(f) === evidenceKey(evidence));
   if (!fact || fact.negative || this.report(fact.atom).state !== "positive-support") throw Error("Unsupported clause source");
   (state.clauses ??= []).push({ ...copy(evidence), clause: copy(clause) });
  });
 }
 experience(scope: string) {
  if (!token(scope)) throw Error("Invalid experience scope");
  const growth = new Growth();
  const seen = new Set<string>();
  for (const fact of this.state.facts) {
   if (fact.provenance?.scope !== scope) continue;
   const identity = JSON.stringify([fact.provenance.origin, key(fact.atom),fact.negative]);
   if (seen.has(identity)) continue;
   seen.add(identity);
   const args = fact.atom.args;
   /* each experience keeps the fact it was read from: Growth is a view over this memory, and its proofs point back
      into it (growth.evidence) */
   const ref = { source: fact.source, revision: fact.revision, id: fact.id };
   if (fact.atom.relation === "dialogue-feedback" && args.length === 2 &&
       ["acknowledge","clarify","answer","close"].includes(args[1])) {
    growth.observe({kind:"feedback",context:args[0],act:args[1] as Act,reward:fact.negative ? -1 : 1},ref);
   } else if (fact.atom.relation === "language-example" && args.length === 4) {
    if (fact.negative) growth.observe({kind:"reject",text:args[0]},ref);
    else growth.observe({kind:"language",example:{text:args[0],relation:args[1],subject:args[2],object:args[3]}},ref);
   }
  }
  growth.sleep(1000);
  return growth;
 }
 resolveLabel(scope: string, label: string) {
  return resolveIdentity(this.state.facts,scope,label);
 }
 describeConcept(category: string, scope: string) {
  if (!token(category) || !token(scope)) throw Error("Invalid concept identity");
  const members = new Map<string, Set<boolean>>();
  const labels = new Map<string, EvidenceRef[]>();
  const traits = new Map<string, Map<string, { positive: EvidenceRef[]; negative: EvidenceRef[] }>>();
  for (const fact of this.state.facts) {
   const [entity, value] = fact.atom.args;
   if (fact.provenance?.scope !== scope || fact.atom.args.length !== 2) continue;
   if (fact.atom.relation === "member" && value === category) {
    const signs = members.get(entity) ?? new Set<boolean>();
    signs.add(!fact.negative);
    members.set(entity, signs);
    const reports = labels.get(entity) ?? [];
    reports.push({id:fact.id,source:fact.source,revision:fact.revision});
    labels.set(entity,reports);
   }
   if (fact.atom.relation !== "property") continue;
   const entities = traits.get(value) ?? new Map<string, {positive:EvidenceRef[];negative:EvidenceRef[]}>();
   const record = entities.get(entity) ?? { positive: [], negative: [] };
   (fact.negative ? record.negative : record.positive).push({ source: fact.source, revision: fact.revision, id: fact.id });
   entities.set(entity, record);
   traits.set(value, entities);
  }
  const positive = [...members].filter(([,signs]) => signs.size === 1 && signs.has(true)).map(([id]) => id);
  const negative = [...members].filter(([,signs]) => signs.size === 1 && signs.has(false)).map(([id]) => id);
  if (positive.length < 2 || !negative.length) return [];
  const candidates = [];
  for (const [property, entities] of traits) {
   const witnesses: EvidenceRef[] = [];
   let inside = 0, outside = 0, contradicted = false;
   for (const [entity, trait] of entities) {
    const member = members.get(entity);
    if (member?.size !== 1) continue;
    const expected = member.has(true);
    if ((expected ? trait.negative : trait.positive).length) { contradicted = true; break; }
    witnesses.push(...(labels.get(entity) ?? []), ...(expected ? trait.positive : trait.negative));
    if (expected) inside++; else outside++;
   }
   if (!contradicted && inside >= 2 && outside > 0) candidates.push({
    property, inside, outside, unknown: positive.length + negative.length - inside - outside, witnesses
   });
  }
  return candidates.sort((a,b) => a.unknown - b.unknown || a.property.localeCompare(b.property));
 }
 evidenceDetails(references: EvidenceRef[]) {
  const ids = new Set(references.map(evidenceKey));
  return this.state.facts.filter(f => ids.has(evidenceKey(f))).map(({id,source,revision,span,negative}) =>
   ({id,source,revision,span,negative}));
 }
 classifyByExample(scope: string, entity: string, category: string) {
  if (![scope, entity, category].every(token)) throw Error("Invalid concept query");
  const applicable = this.state.facts.filter(f => f.provenance?.scope === scope && f.atom.args[0] === entity);
  if (applicable.some(f => f.atom.relation === "member" && f.atom.args[1] === category)) return null;
  for (const candidate of this.describeConcept(category,scope)) {
   if (candidate.unknown > 0) continue;
   const matches = applicable.filter(f => f.atom.relation === "property" && f.atom.args[1] === candidate.property);
   if (!matches.length || matches.some(f => f.negative)) continue;
   return { property:candidate.property, inside:candidate.inside,outside:candidate.outside,
    evidence:this.evidenceDetails([...candidate.witnesses,...matches]) };
  }
  return null;
 }
 private clauseFor(fact: Fact) {
  const row = this.state.clauses?.find(item => evidenceKey(item) === evidenceKey(fact));
  if (row) return row.clause;
  if (fact.atom.relation !== "curriculum-property-law" || ![2,3].includes(fact.atom.args.length)) return null;
  const [category,property,exception] = fact.atom.args;
  return { premises:[{relation:"member",args:["$0",category]}],
   conclusion:{relation:"property",args:["$0",property]},
   exceptions:exception ? [{relation:"property",args:["$0",exception]}] : [] };
 }
 queryProperty(scope: string, entity: string, property: string) {
  const goal = {relation:"property",args:[entity,property]};
  atom(goal);
  if (!token(scope)) throw Error("Invalid property scope");
  const scoped = this.state.facts.filter(f => f.provenance?.scope === scope);
  const reports = scoped.filter(f => key(f.atom) === key(goal));
  const positive = reports.some(f => !f.negative), negative = reports.some(f => f.negative);
  if (reports.length) return { state:positive && negative ? "conflicting" : positive ? "reported" : "refuted",
   evidence:this.evidenceDetails(reports) };
  for (const fact of scoped.filter(f => f.atom.relation === "curriculum-property-law" && !f.negative && f.atom.args[1] === property).slice(0,128)) {
   const ref = {id:fact.id,source:fact.source,revision:fact.revision};
   const proof = this.explainClause(goal,ref,scope);
   if (proof) return {state:"candidate",evidence:this.evidenceDetails([ref,...proof.witnesses])};
  }
  return {state:"unknown",evidence:[]};
 }
 clauseArtifact(reference: EvidenceRef) {
  if (!validRef(reference)) throw Error("Invalid clause reference");
  const fact = this.state.facts.find(item => evidenceKey(item) === evidenceKey(reference));
  const clause = fact && this.clauseFor(fact);
  if (!clause || !fact?.provenance || fact.negative) return null;
  return copy({ version: 1, domain: fact.provenance.scope, reference, clause, sourceAtom: fact.atom });
 }
 explainClause(goal: Atom, reference: EvidenceRef, domain?: string) {
  atom(goal);
  if (!validRef(reference)) throw Error("Invalid clause reference");
  const fact = this.state.facts.find(item => evidenceKey(item) === evidenceKey(reference));
  const clause = fact && this.clauseFor(fact);
  if (!clause || !fact || fact.negative) return null;
  if (domain !== undefined && fact.provenance?.scope !== domain) return null;
  const facts = domain === undefined ? this.state.facts : this.state.facts.filter(item => item.provenance?.scope === domain);
  if (facts.some(item => item.negative && key(item.atom) === key(fact.atom))) return null;
  const witnesses = deriveClause(clause,goal,facts);
  return witnesses ? { conclusion: copy(goal), rule: copy(reference), witnesses } : null;
 }
 explainTransfer(start: Atom, goal: Atom) {
  atom(start);
  atom(goal);
  const report = this.report(start);
  if (report.state !== "positive-support" || key(start) === key(goal)) return null;
  const rules = this.candidates();
  const visited = new Set([key(start)]);
  const queue: { current: Atom; steps: Rule[] }[] = [{ current: start, steps: [] }];
  const contradicted = new Set(this.state.facts.filter(f => f.negative).map(f => key(f.atom)));
  let budget = 4096;
  for (const node of queue) {
   if (node.steps.length >= 8) continue;
   for (const rule of rules) {
    if (--budget < 0) return null;
    const next = this.compiler.apply(rule, node.current);
    if (!next) continue;
    const identity = key(next);
    if (visited.has(identity) || contradicted.has(identity)) continue;
    visited.add(identity);
    const steps = [...node.steps, rule];
    if (identity === key(goal)) {
     const { id, revision, source } = report.evidence[0];
     return copy({ premise: start, conclusion: goal, evidence: { id, revision, source }, steps });
    }
    queue.push({ current: next, steps });
   }
  }
  return null;
 }
 composeProcedure(scope: string, initial: Atom[], goal: Atom) {
  return learnProcedure(this.state.facts, scope, initial, goal);
 }
 planProcedure(goals: Atom[], available: Atom[]) {
  if (!list(goals, 8) || !goals.length || !list(available, 16) || !available.length) throw Error("Invalid planning budget");
  goals.forEach(atom);
  available.forEach(atom);
  const steps = [];
  for (const goal of goals) {
   const direct = this.report(goal);
   if (direct.state === "positive-support") {
    steps.push({ goal: copy(goal), evidence: direct.evidence, transfer: null });
    continue;
   }
   if (direct.state !== "unknown") return null;
   let shortest: ReturnType<MindBotV2["explainTransfer"]> = null;
   for (const premise of available) {
    const proof = this.explainTransfer(premise, goal);
    if (proof && (!shortest || proof.steps.length < shortest.steps.length)) shortest = proof;
   }
   if (!shortest) return null;
   steps.push({ goal: copy(goal), evidence: [], transfer: shortest });
  }
  return steps;
 }
 verifyTransfer(proof: { premise: Atom; conclusion: Atom; evidence: EvidenceRef; steps: Rule[] }) {
  try {
   if (!fields(proof, "premise", "conclusion", "evidence", "steps") || !list(proof.steps, 8) ||
       !proof.steps.length || !this.verifyReport(proof.premise, proof.evidence, false) ||
       this.report(proof.premise).state !== "positive-support") return false;
   atom(proof.conclusion);
   const rules = this.candidates();
   const seen = new Set([key(proof.premise)]);
   let current = proof.premise;
   for (const step of proof.steps) {
    if (!rules.some(rule => key(rule.premise) === key(step.premise) &&
        key(rule.conclusion) === key(step.conclusion) && rule.when?.slot === step.when?.slot &&
        rule.when?.equals === step.when?.equals)) return false;
    const next = this.compiler.apply(step, current);
    if (!next || seen.has(key(next))) return false;
    const report = this.report(next);
    if (report.state === "conflicting" || report.state === "negative-support") return false;
    seen.add(key(next));
    current = next;
   }
   return key(current) === key(proof.conclusion);
  } catch { return false; }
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
   /* "Tom ate rice" says what was, not what is: past and future statements stay as readings, never current facts. */
   if(d.modality!=="asserted"||d.tense||!d.fact||s.facts.length>=8192)continue;
   if(managed.has(d.source)&&managed.get(d.source)!==d.revision)continue;
   s.facts.push({id:d.fact,source:d.source,revision:d.revision,atom:copy(d.atom),negative:d.negative});
  }
 }
 /** What language sources said was true in the past or will be true in the future. These are kept with their tense
  *  and never answer a question about now (query); this is where a question about then is answered. */
 queryHistory(a:Atom){
  atom(a);
  const k=key(a);
  return (this.state.language?.derivations??[]).filter(d=>d.tense&&d.modality==="asserted"&&d.fact&&key(d.atom)===k)
   .map(d=>({tense:d.tense!,negative:d.negative,source:d.source,revision:d.revision,id:d.fact!}));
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
   interpretAll(l,this.languageBudget());this.syncLanguageFacts(s);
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
  await this.change(s=>{const l=this.language(s);consolidate(l,l.clock,modelOf(l,this.languageBudget()));closeLanguageBook(l,source);l.clock++;interpretAll(l,this.languageBudget());this.syncLanguageFacts(s);});
 }
 async consolidateLanguage(){let added=0;await this.change(s=>{{const l=this.language(s);added=consolidate(l,l.clock,modelOf(l,this.languageBudget()));}this.language(s).clock++;});return added;}
 /** For the Language Academy: bounded edits to curricula, practice and review state, validated like any change. */
 async changeLanguage(fn:(l:LanguageState)=>void,options:{reread?:boolean}={}){await this.change(s=>{
  const l=this.language(s),seen=[l.observations,l.observations.length,l.consolidated,l.consolidated.length];
  fn(l);
  /* Text is read again only when the evidence or the kept words changed, or when the caller asks (review edits do not). */
  const changed=seen[0]!==l.observations||seen[1]!==l.observations.length||seen[2]!==l.consolidated||seen[3]!==l.consolidated.length;
  if(options.reread??changed){interpretAll(l,this.languageBudget());this.syncLanguageFacts(s);}
 });}
 /** This instance's language work budget. Each instance keeps its own, so one product's setting never changes another's. */
 private langBudget?:LanguageBudget;
 languageBudget():LanguageBudget{return this.langBudget??defaultLanguageBudget();}
 configureLanguage(next:Partial<LanguageBudget>){this.langBudget=mergeLanguageBudget(this.languageBudget(),next);}
 /** The language model of the saved state, built once and reused until the state changes. */
 languageModel(){return modelOf(this.state.language??emptyLanguageState(),this.languageBudget());}
 languageSnapshot():LanguageState{return copy(this.state.language??emptyLanguageState());}
 read(text:string,lang?:string){
  if(typeof text!=="string"||!text.length||text.length>1024)throw Error("Invalid text");
  return modelOf(this.state.language??emptyLanguageState(),this.languageBudget()).parse(text,{...(lang?{lang}:{}),record:false});
 }
 say(meaning:LangMeaning,lang:string){
  if(!validMeaning(meaning))throw Error("Invalid meaning");
  return modelOf(this.state.language??emptyLanguageState(),this.languageBudget()).realize(meaning,lang);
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
 languageCompetence(lang:string,ocrModels:string[]=[]){return assessCompetence(this.state.language??emptyLanguageState(),lang,ocrModels,{budget:this.languageBudget()});}
 languageGaps(){return copy(this.state.language?.gaps??[]);}
 exportSnapshot():Snapshot{return copy(this.state);}
 /** The revisions ever written for a source, oldest first (a forgotten source keeps its history, so none is reused). */
 revisionsOf(source:string):string[]{return (this.state.revisions??[]).filter(r=>r.source===source).map(r=>r.revision);}
 /** Whether anything is known from a source now: facts, meanings, clauses or language evidence. */
 holds(source:string):boolean{const s=this.state;return s.facts.some(f=>f.source===source)||!!s.meanings?.some(m=>m.source===source)||!!s.clauses?.some(c=>c.source===source)||!!s.language?.observations.some(o=>o.ref.source===source);}
 /** Whether a source was forgotten (and stays forgotten until studied again on purpose). */
 forgotten(source:string):boolean{return !!this.state.forgotten?.includes(source)||!!this.ledger?.has(source);}
 private rankedGaps(pending: ReadonlyMap<string, number>) {
  const counts = new Map((this.state.studyGaps ?? []).map(gap => [key(gap.question), gap.count]));
  for (const [id, count] of pending) counts.set(id, Math.min(1000, (counts.get(id) ?? 0) + count));
  const answered = new Set(this.state.facts.map(fact => key(fact.atom)));
  return [...counts].filter(([id]) => !answered.has(id)).sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0])).slice(0,256);
 }
 nextGap(){return this.rankedGaps(this.gaps)[0]?.[0] ?? null;}
 async consolidate() {
  const pending = new Map(this.gaps);
  const ranked = this.rankedGaps(pending);
  const gaps = ranked.map(([id,count]) => {
   const [relation,args] = JSON.parse(id) as [string,string[]];
   return { question: { relation,args }, count };
  });
  if (pending.size || JSON.stringify(gaps) !== JSON.stringify(this.state.studyGaps ?? [])) {
   await this.change(s => { s.studyGaps = gaps; });
   for (const [id,count] of pending) {
    const remainder = (this.gaps.get(id) ?? 0) - count;
    if (remainder > 0) this.gaps.set(id,remainder);
    else this.gaps.delete(id);
   }
  }
  return copy(gaps);
 }

 setMentor(provider?: (a:Atom,signal:AbortSignal)=>Promise<Lesson[]>){
  if(provider!==undefined&&typeof provider!=="function")throw Error("Invalid teacher");
  this.epoch++;
  this.teaching?.abort();
  this.mentor=provider;
 }
 selectMentor(options: {
  providerId: string; location: "local" | "remote"; localOnly: boolean;
  relations: string[]; maxRequests: number; maxCost: number; costPerRequest: number;
 }, provider: (input: Atom, signal: AbortSignal) => Promise<Lesson[]>) {
  if (!options || !token(options.providerId) || !["local", "remote"].includes(options.location) ||
      typeof options.localOnly !== "boolean" || (options.localOnly && options.location !== "local") ||
      !list(options.relations, 64) || !options.relations.length || !options.relations.every(token) ||
      ![options.maxRequests, options.maxCost, options.costPerRequest].every(n => Number.isSafeInteger(n) && n >= 0) ||
      typeof provider !== "function") throw Error("Invalid Mentor policy");
  const allowed = new Set(options.relations);
  const { maxRequests, maxCost, costPerRequest, providerId } = options;
  let calls = 0, cost = 0;
  this.setMentor((input, signal) => {
   if (!allowed.has(input.relation)) throw Error("Outside Mentor data scope");
   if (calls >= maxRequests || costPerRequest > maxCost - cost) throw Error("Mentor budget exhausted");
   calls++;
   cost += costPerRequest;
   return provider(input, signal);
  });
  return () => ({ providerId, calls, reservedCost: cost });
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
