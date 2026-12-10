// Experimental semantic contract. No automatic trust promotion.
export type Entity={id:string;label:string;kind:"individual"|"class"|"unknown"};
export type Proposition={subject:string;predicate:string;object:string;polarity:"positive"|"negative";modality:"asserted"|"possible"|"hypothetical"|"unknown";scope:string;time:string};
export type Source={id:string;revision:string;span:string};
export type Claim={id:string;meaning:Proposition;source:Source;parents:string[];state:"reported"|"candidate"};
const exact=(v:unknown,keys:string[])=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(v,k));
const clone=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
const field=(v:unknown):v is string=>typeof v==="string"&&v.length>0&&v.length<=256;
export class SemanticMemory{
 private entities=new Map<string,Entity>();
 private claims=new Map<string,Claim>();
 register(e:Entity){
  if(!exact(e,["id","label","kind"])||!field(e.id)||!field(e.label)||!["individual","class","unknown"].includes(e.kind)||this.entities.has(e.id)||this.entities.size>=4096)throw new Error("Invalid entity");
  this.entities.set(e.id,clone(e));
 }
 resolve(label:string){return [...this.entities.values()].filter(e=>e.label===label).map(clone);}
 add(c:Claim){
  if(!exact(c,["id","meaning","source","parents","state"])||!exact(c.meaning,["subject","predicate","object","scope","time","polarity","modality"])||!exact(c.source,["id","revision","span"]))throw new Error("Invalid claim shape");
  const m=c.meaning,s=c.source;
  if(this.claims.size>=8192||this.claims.has(c.id)||![c.id,m.subject,m.predicate,m.object,m.scope,m.time,s.id,s.revision,s.span].every(field)||!this.entities.has(m.subject)||!this.entities.has(m.object)||!["positive","negative"].includes(m.polarity)||!["asserted","possible","hypothetical","unknown"].includes(m.modality)||!["reported","candidate"].includes(c.state)||!Array.isArray(c.parents)||c.parents.length>32||c.parents.some(p=>!this.claims.has(p))||(c.parents.length>0&&c.state!=="candidate"))throw new Error("Invalid claim");
  this.claims.set(c.id,clone(c));
 }
 invalidate(source:string,revision:string){
  if(!field(source)||!field(revision))throw new Error("Invalid source");
  const removed=new Set([...this.claims.values()].filter(c=>c.source.id===source&&c.source.revision===revision).map(c=>c.id));
  // Insertion order is topological: parents must already exist.
  for(const c of this.claims.values())if(c.parents.some(p=>removed.has(p)))removed.add(c.id);
  for(const id of removed)this.claims.delete(id);
  return [...removed];
 }
 inspect(q:Omit<Proposition,"polarity">){
  const keys=["subject","predicate","object","scope","time","modality"] as const;
  if(!exact(q,[...keys])||!keys.every(k=>field(q[k]))||!["asserted","possible","hypothetical","unknown"].includes(q.modality))throw new Error("Invalid query");
  const matches=[...this.claims.values()].filter(c=>c.state==="reported"&&keys.every(k=>c.meaning[k]===q[k]));
  const positive=matches.some(c=>c.meaning.polarity==="positive"),negative=matches.some(c=>c.meaning.polarity==="negative");
  return {state:positive&&negative?"conflicting":positive?"positive-support":negative?"negative-support":"unknown",claims:clone(matches)};
 }
}
