import {describe,it,expect} from "vitest";
import {SemanticMemory,type Claim} from "../src/developmental/semantic";
import {Hypotheses} from "../src/developmental/hypotheses";
describe("research contracts",()=>{
 it("keeps homonyms separate and invalidates dependent candidates",()=>{
 const m=new SemanticMemory();
 for(const id of ["a","b","c"])m.register({id,label:"same",kind:"unknown"});
 expect(m.resolve("same")).toHaveLength(3);
 const base:Claim={id:"1",meaning:{subject:"a",predicate:"uses",object:"b",scope:"lab",time:"now",polarity:"positive",modality:"asserted"},source:{id:"doc",revision:"1",span:"1"},parents:[],state:"reported"};
 m.add(base);m.add({...base,id:"2",meaning:{...base.meaning,polarity:"negative"},source:{...base.source,id:"other"}});
 m.add({...base,id:"3",parents:["1"],state:"candidate",source:{...base.source,id:"derived"}});
 m.add({...base,id:"4",parents:["3"],state:"candidate",source:{...base.source,id:"derived"}});
 const {polarity,...q}=base.meaning;
 expect(m.inspect(q).state).toBe("conflicting");
 expect(m.invalidate("doc","1")).toEqual(["1","3","4"]);
 expect(m.inspect(q).state).toBe("negative-support");
 });
 it("records exceptions instead of promoting frequent properties",()=>{
 const h=new Hypotheses();h.observe({id:"a",category:"fruit",properties:["tree"]});h.observe({id:"b",category:"fruit",properties:["herb"]});
 expect(h.candidates("fruit").find(c=>c.property==="tree")?.missing).toEqual(["b"]);
 });
});
