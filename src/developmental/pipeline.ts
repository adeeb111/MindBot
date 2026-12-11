import {SemanticMemory} from "./semantic.ts";
export type Book={id:string;revision:string;text:string};
export type Question={subject:string;object:string;predicate:"subclass"|"member"};
const label=/^[a-z][a-z0-9-]*(?: [a-z][a-z0-9-]*){0,5}$/;
const valid=(s:string)=>label.test(s)&&s.length<=80&&!/\b(not|may|might|former|alleged|fictional|and|or|if|is|are|was|were|every|some|all|no|never|a|an|the)\b/.test(s);
type Edge={id:string;subject:string;object:string;predicate:"subclass"|"member";negative:boolean;source:{id:string;revision:string;span:string}};
// Controlled curriculum extraction, shared by the in-memory experiment and durable runtime adapter.
export function extractTaxonomy(book:Book,learning=true){
 if(typeof book?.text!=="string"||book.text.length>65536)throw new Error("Book budget");
  const lines=book.text.split(/\r?\n/);if(lines.length>512)throw new Error("Line budget");
  const edges:Edge[]=[];
  if(learning)for(let i=0;i<lines.length;i++){
   const m=/^([a-z0-9 -]+) is (not )?(a subclass of|a subtype of|a member of|an instance of) ([a-z0-9 -]+)\.$/.exec(lines[i].trim().toLowerCase());
   if(!m||!valid(m[1])||!valid(m[4]))continue;
   edges.push({id:JSON.stringify([book.id,book.revision,i]),subject:m[1],object:m[4],predicate:(m[3]==="a subclass of"||m[3]==="a subtype of")?"subclass":"member",negative:!!m[2],source:{id:book.id,revision:book.revision,span:String(i+1)}});
  }
 return {edges,unresolved:lines.length-edges.length};
}
export class StudyPipeline{
 private books=new Map<string,{revision:string;edges:Edge[]}>();
 private memory=new SemanticMemory();
 private revisions=new Set<string>();
 private readonly learning:boolean;
 constructor(learning=true){this.learning=learning;}
 study(book:Book){
  if(!book||typeof book.id!=="string"||typeof book.revision!=="string"||typeof book.text!=="string"||Object.keys(book).length!==3||!book.id||book.id.length>80||!book.revision||book.revision.length>80||book.text.length>65536||(!this.books.has(book.id)&&this.books.size>=32))throw new Error("Book budget");
  const revisionKey=JSON.stringify([book.id,book.revision]);if(this.revisions.has(revisionKey)||this.revisions.size>=8192)throw new Error("Revision reused or history budget");
  const {edges,unresolved}=extractTaxonomy(book,this.learning);
  const next=new Map(this.books);next.set(book.id,{revision:book.revision,edges});this.replace(next);this.revisions.add(revisionKey);
  return {accepted:edges.length,unresolved};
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
 exportSource(id:string,revision:string){return this.memory.exportSource(id,revision);}
 forget(id:string){const next=new Map(this.books);if(!next.delete(id))return false;this.replace(next);return true;}
 answer(q:Question){
  if(!q||Object.keys(q).length!==3||typeof q.subject!=="string"||typeof q.object!=="string"||!valid(q.subject)||!valid(q.object)||!["member","subclass"].includes(q.predicate))return {state:"unknown" as const,proof:[] as string[]};
  const edges=[...this.books.values()].flatMap(b=>b.edges);
  const groups=new Map<string,Edge[]>();
  for(const e of edges){const k=JSON.stringify([e.predicate,e.subject]);const a=groups.get(k)??[];a.push(e);groups.set(k,a);}
  const reported=this.memory.inspect({
   subject:(q.predicate==="member"?"individual:":"class:")+q.subject,
   object:"class:"+q.object,predicate:q.predicate,scope:"controlled-curriculum",
   time:"unspecified",modality:"asserted"
  });
  const negative=reported.claims.filter(c=>c.meaning.polarity==="negative").map(c=>c.id);
  const queue=[{node:q.subject,first:true,conflict:false,proof:[] as string[]}],seen=new Set<string>();
  let steps=0;let disputed:string[]|undefined;
  for(let i=0;i<queue.length;i++){
   const cur=queue[i],byTarget=new Map<string,Edge[]>();
   for(const e of groups.get(JSON.stringify([cur.first?q.predicate:"subclass",cur.node]))??[]){
    if(++steps>32768)return {state:"unknown" as const,proof:[] as string[]};
    const a=byTarget.get(e.object)??[];a.push(e);byTarget.set(e.object,a);
   }
   for(const [node,group] of byTarget){
    const positive=group.find(e=>!e.negative);if(!positive)continue;
    const opposing=group.filter(e=>e.negative).map(e=>e.id);
    const conflict=cur.conflict||opposing.length>0;
    const proof=[...cur.proof,positive.id,...opposing];
    if(node===q.object){
     if(!conflict)return {state:negative.length?"conflicting" as const:"candidate" as const,proof:[...proof,...negative]};
     disputed??=proof;
    }
    const key=JSON.stringify([node,conflict]);if(!seen.has(key)){seen.add(key);queue.push({node,first:false,conflict,proof});}
   }
  }
  if(disputed)return {state:"blocked-conflict" as const,proof:disputed};
  return {state:negative.length?"negative-report" as const:"unknown" as const,proof:negative};
 }
 // Recheck a positive chain against current source revisions and opposing reports.
 verify(q:Question,proof:string[]):boolean{
  if(!q||typeof q.subject!=="string"||typeof q.object!=="string"||!valid(q.subject)||!valid(q.object)||!["member","subclass"].includes(q.predicate)||!Array.isArray(proof)||!proof.length||proof.length>4096)return false;
  const edges=[...this.books.values()].flatMap(b=>b.edges),byId=new Map(edges.map(e=>[e.id,e]));
  let node=q.subject;
  for(let i=0;i<proof.length;i++){
   const e=byId.get(proof[i]);if(!e||e.negative||e.subject!==node||e.predicate!==(i===0?q.predicate:"subclass")||edges.some(x=>x.negative&&x.subject===e.subject&&x.object===e.object&&x.predicate===e.predicate))return false;
   node=e.object;
  }
  return node===q.object&&!edges.some(e=>e.negative&&e.subject===q.subject&&e.object===q.object&&e.predicate===q.predicate);
 }
}
