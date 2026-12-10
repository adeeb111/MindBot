// Candidate discovery only. No API to activate learned rules.
export type Observation={id:string;category:string;properties:string[]};
export class Hypotheses{
 private rows=new Map<string,Observation>();
 observe(o:Observation){
  if(this.rows.size>=1000||this.rows.has(o.id)||![o.id,o.category,...o.properties].every(s=>typeof s==="string"&&s.length>0&&s.length<=128)||o.properties.length>32)throw new Error("Invalid observation");
  this.rows.set(o.id,{...o,properties:[...new Set(o.properties)]});
 }
 candidates(category:string){
  const rows=[...this.rows.values()],inside=rows.filter(r=>r.category===category);
  const props=[...new Set(inside.flatMap(r=>r.properties))];
  return props.map(property=>({category,property,state:"candidate" as const,support:inside.filter(r=>r.properties.includes(property)).map(r=>r.id),missing:inside.filter(r=>!r.properties.includes(property)).map(r=>r.id),outside:rows.filter(r=>r.category!==category&&r.properties.includes(property)).map(r=>r.id)}));
 }
 forget(id:string){return this.rows.delete(id);}
}
