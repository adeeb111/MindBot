// Experimental V2 vertical slice. No production entrypoint or external I/O.
export type Atom={relation:string;args:string[]};
export type Rule={premise:Atom;conclusion:Atom};
export type Lesson={id:string;positive:boolean;before:Atom;after:Atom};
export type Fact={id:string;source:string;revision:string;atom:Atom;negative:boolean};
export type Snapshot={version:1;facts:Fact[];lessons:Lesson[]};
const token=(x:unknown):x is string=>typeof x==="string"&&x.length>0&&x.length<=128&&!x.startsWith("$");
const copy=<T>(x:T):T=>JSON.parse(JSON.stringify(x));
const key=(a:Atom)=>JSON.stringify([a.relation,a.args]);
function atom(a:Atom){if(!a||!token(a.relation)||!Array.isArray(a.args)||a.args.length<1||a.args.length>4||!a.args.every(token))throw Error("Invalid atom");}
function fact(f:Fact){if(!f||![f.id,f.source,f.revision].every(token)||typeof f.negative!=="boolean")throw Error("Invalid fact");atom(f.atom);}
function lesson(l:Lesson){if(!l||!token(l.id)||typeof l.positive!=="boolean")throw Error("Invalid lesson");atom(l.before);atom(l.after);}
export interface LocalStore {load():Promise<Snapshot|null>;save(next:Snapshot):Promise<void>}
// Host must supply an atomic, isolated durable store. Single writer per store.
export class Genesis {
 static readonly version=1;
 static readonly primitives=["typed atoms","explicit negative evidence","equality","bounded single-premise substitution"];
}
export class Compiler {
 // Induce variable mappings from distinct labelled examples, never activate them.
 propose(examples:Lesson[]):Rule[]{
  if(examples.length>512)throw Error("Lesson budget");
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
   const rule={premise:{relation:a.before.relation,args:a.before.args.map((_,i)=>"$"+i)},conclusion:{relation:a.after.relation,args:mapping.map(m=>"$"+m[0])}};
   if(examples.some(l=>!l.positive&&key(this.apply(rule,l.before)??{relation:"",args:[]})===key(l.after)))continue;
   rules.push(rule);
  }
  return rules;
 }
 apply(r:Rule,a:Atom):Atom|null{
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
 private mentor?: (a:Atom)=>Promise<Lesson[]>;
 readonly compiler=new Compiler();
 constructor(private readonly store:LocalStore){}
 async open(){if(this.busy)throw Error("Busy");this.busy=true;try{const s=await this.store.load();if(s){this.validate(s);this.state=copy(s);}}finally{this.busy=false;}}
 private validate(s:Snapshot){
  if(!s||s.version!==1||!Array.isArray(s.facts)||!Array.isArray(s.lessons)||s.facts.length>8192||s.lessons.length>512)throw Error("Snapshot bounds");
  s.facts.forEach(fact);s.lessons.forEach(lesson);
  if(new Set(s.facts.map(f=>f.id)).size!==s.facts.length||new Set(s.lessons.map(l=>l.id)).size!==s.lessons.length)throw Error("Duplicate identity");
 }
 private async change(fn:(s:Snapshot)=>void){if(this.busy)throw Error("Busy");this.busy=true;try{const next=copy(this.state);fn(next);this.validate(next);await this.store.save(copy(next));this.state=next;}finally{this.busy=false;}}
 async study(facts:Fact[]){if(!Array.isArray(facts)||facts.length>512)throw Error("Study budget");facts.forEach(fact);await this.change(s=>{s.facts.push(...copy(facts));});}
 async forget(source:string){if(!token(source))throw Error("Invalid source");await this.change(s=>{s.facts=s.facts.filter(f=>f.source!==source);});}
 async practice(l:Lesson){lesson(l);await this.change(s=>{s.lessons.push(copy(l));});}
 candidates(){return this.compiler.propose(this.state.lessons);}
 query(a:Atom){
  atom(a);const matches=this.state.facts.filter(f=>key(f.atom)===key(a)),p=matches.some(f=>!f.negative),n=matches.some(f=>f.negative);
  const state=p&&n?"conflicting":p?"positive-support":n?"negative-support":"unknown";
  if(state==="unknown"&&this.gaps.size<256){const k=key(a);this.gaps.set(k,Math.min(1000,(this.gaps.get(k)??0)+1));}
  return {state,proof:matches.map(f=>f.id)};
 }
 // Academy preview: hypotheses are never ordinary evidence.
 preview(a:Atom){atom(a);return this.candidates().map(r=>this.compiler.apply(r,a)).filter((x):x is Atom=>x!==null);}
 nextGap(){return [...this.gaps.entries()].sort((a,b)=>b[1]-a[1])[0]?.[0]??null;}
 setMentor(provider?: (a:Atom)=>Promise<Lesson[]>){this.epoch++;this.mentor=provider;}
 async requestLesson(a:Atom){atom(a);const provider=this.mentor,epoch=this.epoch;if(!provider)return [];const result=await provider(copy(a));if(epoch!==this.epoch)return [];if(!Array.isArray(result)||result.length>32)throw Error("Teacher budget");result.forEach(lesson);return copy(result);}
 // Teacher proposals require explicit practice ingestion; no automatic trust or execution.
}
