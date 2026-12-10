import {describe,it,expect} from "vitest";
import {SemanticMemory,type Claim,type Proposition} from "../src/developmental/semantic";
import {Hypotheses} from "../src/developmental/hypotheses";
import {StudyPipeline} from "../src/developmental/pipeline";
describe("research hardening",()=>{
 it("rejects partial queries and isolates candidate support",()=>{
  const m=new SemanticMemory();
  for(const id of ["a","b"])m.register({id,label:id,kind:"unknown"});
  const c:Claim={id:"1",meaning:{subject:"a",object:"b",predicate:"uses",scope:"lab",time:"now",modality:"asserted",polarity:"positive"},source:{id:"d",revision:"1",span:"1"},parents:[],state:"candidate"};
  m.add(c);
  const {polarity,...q}=c.meaning;
  expect(()=>m.inspect({} as Omit<Proposition,"polarity">)).toThrow();
  expect(m.inspect(q).state).toBe("unknown");
 });
 it("rejects reuse of current revision and includes revision in proof",()=>{
  const p=new StudyPipeline();
  p.study({id:"book",revision:"1",text:"Ada is a member of group."});
  expect(()=>p.study({id:"book",revision:"1",text:"Ada is not a member of group."})).toThrow();
  expect(p.answer({subject:"ada",object:"group",predicate:"member"}).proof).toEqual([JSON.stringify(["book","1",0])]);
 });
 it("distinguishes missing and negative observations",()=>{
  const h=new Hypotheses();
  h.observe({id:"a",category:"c",properties:["p"]});
  h.observe({id:"b",category:"c",properties:[],negative:["p"]});
  h.observe({id:"d",category:"c",properties:[]});
  expect(h.candidates("c")[0].negative).toEqual(["b"]);
  expect(h.candidates("c")[0].missing).toEqual(["d"]);
 });
});
