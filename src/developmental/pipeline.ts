import {SemanticMemory} from "./semantic";
export type Book={id:string;revision:string;text:string};
export type Question={subject:string;object:string;predicate:"subclass"|"member"};
const label=/^[a-z][a-z0-9-]*(?: [a-z][a-z0-9-]*){0,5}$/;
const valid=(s:string)=>label.test(s)&&s.length<=80&&!/\b(not|may|might|former|alleged|fictional|and|or|if|is|are|was|were|every|some|all|no|never|a|an|the)\b/.test(s);
type Edge={id:string;subject:string;object:string;predicate:"subclass"|"member";negative:boolean;source:{id:string;revision:string;span:string}};
export class StudyPipeline{
 private books=new Map<string,{revision:string;edges:Edge[]}>();
 private memory=new SemanticMemory();
 constructor(private readonly learning=true){}
 study(book:Book){
  if(!book||typeof book.id!=="string"||typeof book.revision!=="string"||typeof book.text!=="string"||Object.keys(book).length!==3||!book.id||book.id.length>80||!book.revision||book.revision.length>80||book.text.length>65536||(!this.books.has(book.id)&&this.books.size>=32))throw new Error("Book budget");
  const prior=this.books.get(book.id);if(prior?.revision===book.revision)throw new Error("Revision reused");
  const lines=book.text.split(/\r?\n/);if(lines.length>512)throw new Error("Line budget");
  const edges:Edge[]=[];
  if(this.learning)for(let i=0;i<lines.length;i++){
   const m=/^([a-z0-9 -]+) is (not )?(a subclass of|a member of) ([a-z0-9 -]+)\.$/.exec(lines[i].trim().toLowerCase());
   if(!m||!valid(m[1])||!valid(m[4]))continue;
   edges.push({id:JSON.stringify([book.id,book.revision,i]),subject:m[1],object:m[4],predicate:m[3]==="a subclass of"?"subclass":"member",negative:!!m[2],source:{id:book.id,revision:book.revision,span:String(i+1)}});
  }
  const next=new Map(this.books);next.set(book.id,{revision:book.revision,edges});this.replace(next);
  return {accepted:edges.length,unresolved:lines.length-edges.length};
 }
 private replace(next:typeof this.books){
  const memory=new SemanticMemory(),seen=new Set<string>();
  for(const b of next.values())for(const e of b.edges){
   for(const [id,kind] of [[e.predicate==="member"?"individual:"+e.subject:"class:"+e.subject,e.predicate==="member"?"individual":"class"],["class:"+e.object,"class"]] as const){
    if(!seen.has(id)){memory.register({id,label:id.slice(id.indexOf(":")+1),kind});seen.add(id);}
   }
   memory.add({id:e.id,meaning:{subject:(e.predicate==="member"?"individual:":"class:")+e.subject,object:"class:"+e.object,predicate:e.predicate,scope:"controlled-curriculum",time:"unspecified",modality:"asserted",polarity:e.negative?"negative":"positive"},source:e.source,parents:[],state:"reported"});
  }
  this.memory=memory;this.books=next;
 }
 forget(id:string){const next=new Map(this.books);if(!next.delete(id))return false;this.replace(next);return true;}
 answer(q:Question){
  if(!q||Object.keys(q).length!==3||typeof q.subject!=="string"||typeof q.object!=="string"||!valid(q.subject)||!valid(q.object)||!["member","subclass"].includes(q.predicate))return {state:"unknown" as const,proof:[] as string[]};
  const inspect=(subject:string,object:string,predicate:Question["predicate"])=>this.memory.inspect({subject:(predicate==="member"?"individual:":"class:")+subject,object:"class:"+object,predicate,scope:"controlled-curriculum",time:"unspecified",modality:"asserted"});
  const direct=inspect(q.subject,q.object,q.predicate);
  if(direct.state==="conflicting")return {state:"conflicting" as const,proof:direct.claims.map(c=>c.id)};
  const adjacency=new Map<string,Set<string>>();
  for(const b of this.books.values())for(const e of b.edges){const key=JSON.stringify([e.predicate,e.subject]);let targets=adjacency.get(key);if(!targets){targets=new Set();adjacency.set(key,targets);}targets.add(e.object);}
  let steps=0;
  const queue=[{node:q.subject,proof:[] as string[],first:true}],seen=new Set<string>();
  for(let i=0;i<queue.length;i++){
   const cur=queue[i];
   for(const n of adjacency.get(JSON.stringify([cur.first?q.predicate:"subclass",cur.node]))??[]){
    if(++steps>8192)return {state:"unknown" as const,proof:[] as string[]};
    const hit=inspect(cur.node,n,cur.first?q.predicate:"subclass");
    if(hit.state!=="positive-support")continue;
    const proof=[...cur.proof,...hit.claims.map(c=>c.id)];
    if(n===q.object)return {state:direct.state==="negative-support"?"conflicting" as const:"candidate" as const,proof:[...proof,...(direct.state==="negative-support"?direct.claims.map(c=>c.id):[])]};
    if(!seen.has(n)){seen.add(n);queue.push({node:n,proof,first:false});}
   }
  }
  return {state:direct.state==="negative-support"?"negative-report" as const:"unknown" as const,proof:direct.claims.map(c=>c.id)};
 }
}
