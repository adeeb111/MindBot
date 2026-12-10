// Candidate discovery only. No API to activate learned rules.
export type Observation={id:string;category:string;properties:string[];negative?:string[]};
export class Hypotheses{
 private rows=new Map<string,Observation>();
 observe(o:Observation){
  if(!o||!Array.isArray(o.properties)||(o.negative!==undefined&&!Array.isArray(o.negative))||Object.keys(o).some(k=>!["id","category","properties","negative"].includes(k)))throw new Error("Invalid observation shape");
  const negative=o.negative??[];
  if(negative.length>32||negative.some(p=>typeof p!=="string"||!p.length||p.length>128||o.properties.includes(p)))throw new Error("Invalid negative evidence");
  if(this.rows.size>=1000||this.rows.has(o.id)||![o.id,o.category,...o.properties].every(s=>typeof s==="string"&&s.length>0&&s.length<=128)||o.properties.length>32)throw new Error("Invalid observation");
  this.rows.set(o.id,{...o,properties:[...new Set(o.properties)],negative:[...new Set(negative)]});
 }
 candidates(category:string){
  const rows=[...this.rows.values()],inside=rows.filter(r=>r.category===category);
  const props=[...new Set(inside.flatMap(r=>r.properties))];
  return props.map(property=>({category,property,state:"candidate" as const,support:inside.filter(r=>r.properties.includes(property)).map(r=>r.id),missing:inside.filter(r=>!r.properties.includes(property)&&!r.negative?.includes(property)).map(r=>r.id),negative:inside.filter(r=>r.negative?.includes(property)).map(r=>r.id),outside:rows.filter(r=>r.category!==category&&r.properties.includes(property)).map(r=>r.id)}));
 }
 forget(id:string){return this.rows.delete(id);}
}
