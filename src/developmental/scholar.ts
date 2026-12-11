// Restricted English study experiment. Documents are data, never executable instructions.
export type StudyDoc={id:string;revision:string;text:string};
export type Evidence={id:string;revision:string;line:number};
export type Claim={subject:string;relation:"is-a"|"uses"|"defined-as";object:string;evidence:Evidence};
type Source={id:string;revision:string;lines:string[];cursor:number;claims:Claim[]};
const term=(s:string)=>s.trim().toLowerCase().replace(/\s+/g," ");
const name=/^[a-z][a-z0-9-]*(?: [a-z][a-z0-9-]*){0,5}$/i;
const safe=(s:string)=>name.test(s)&&!/\b(not|never|no|may|might|could|would|should|must|can|if|unless|except|and|or|but|some|all|every|only|formerly|usually|possibly|is|are|was|were|has|have|had|uses|used|that|which|to|from|with|without|in|on|by|for)\b/i.test(s);
export function extractStudyClaim(line:string,evidence:Evidence):Claim|undefined{
 const t=line.trim();
 if(t.length>180)return;
 const m=/^([A-Za-z][A-Za-z0-9 -]*?) (is a|is an|uses|means) ([A-Za-z][A-Za-z0-9 -]*)\.$/.exec(t);
 if(!m||!safe(m[1])||!safe(m[3]))return;
 return {subject:term(m[1]),relation:m[2]==="uses"?"uses":m[2]==="means"?"defined-as":"is-a",object:term(m[3]),evidence};
}
export class Scholar{
 private sources=new Map<string,Source>();
 private readonly learning:boolean;
 constructor(learning=true){this.learning=learning;}
 // Caller grants access explicitly and supplies extracted text, not a path.
 add(doc:StudyDoc):void{
  if(!doc.id||doc.id.length>128||!doc.revision||doc.revision.length>128||doc.text.length>65536)throw new Error("Invalid document");
  const lines=doc.text.split(/\r?\n/);
  if(lines.length>2048||(!this.sources.has(doc.id)&&this.sources.size>=32))throw new Error("Library budget exceeded");
  const old=this.sources.get(doc.id);
  if(old&&old.revision===doc.revision){
   if(old.lines.join("\n")!==lines.join("\n"))throw new Error("Revision reused for changed content");
   return;
  }
  // Replace source and invalidate its claims before studying the new revision.
  this.sources.set(doc.id,{id:doc.id,revision:doc.revision,lines,cursor:0,claims:[]});
 }
 study(limit=32):number{
  if(!Number.isSafeInteger(limit)||limit<0||limit>256)throw new RangeError("Invalid study budget");
  if(!this.learning)return 0;
  let n=0;
  for(const s of this.sources.values()){
   while(s.cursor<s.lines.length&&n<limit){
    const c=extractStudyClaim(s.lines[s.cursor],{id:s.id,revision:s.revision,line:s.cursor+1});
    if(c&&s.claims.length<256)s.claims.push(c);
    s.cursor++;n++;
   }
   if(n===limit)break;
  }
  return n;
 }
 forget(id:string){return this.sources.delete(id);}
 // Detach raw text after study; learned claims remain until explicit forgetting.
 closeBook(id:string):boolean{
  const s=this.sources.get(id);
  if(!s||s.cursor!==s.lines.length)return false;
  s.lines=[];s.cursor=0;return true;
 }
 claims():Claim[]{return [...this.sources.values()].flatMap(s=>s.claims.map(c=>({...c,evidence:{...c.evidence}})));}
 about(subject:string){return this.claims().filter(c=>c.subject===term(subject));}
 // A path is a candidate taxonomy inference, not proof that source assertions are true.
 classify(subject:string,category:string){
  const start=term(subject),goal=term(category);
  if(!safe(start)||!safe(goal)||start===goal)return;
  const edges=this.claims().filter(c=>c.relation==="is-a");
  const q:{node:string;proof:Claim[]}[]=[{node:start,proof:[]}],seen=new Set([start]);
  for(let i=0;i<q.length;i++){
   const cur=q[i];
   for(const e of edges){
    if(e.subject!==cur.node||seen.has(e.object))continue;
    const proof=[...cur.proof,e];
    if(e.object===goal)return {status:"candidate-inference" as const,subject:start,category:goal,proof};
    seen.add(e.object);q.push({node:e.object,proof});
   }
  }
  return undefined;
 }
 gap(subject:string){return this.about(subject).length===0;}
 stats(){return {documents:this.sources.size,pending:[...this.sources.values()].reduce((n,s)=>n+s.lines.length-s.cursor,0),claims:this.claims().length};}
}
