import {describe,it,expect} from "vitest";
import {Scholar} from "../src/developmental/scholar";
describe("Scholar",()=>{
 it("learns from unlabelled controlled prose and transfers across books",()=>{
 const a=new Scholar(false),b=new Scholar();
 for(const s of [a,b]){
 s.add({id:"one",revision:"1",text:"Aster is a shrub."});
 s.add({id:"two",revision:"1",text:"Shrub is a plant."});
 s.study();s.closeBook("one");s.closeBook("two");
 }
 expect(a.classify("Aster","plant")).toBeUndefined();
 expect(b.classify("Aster","plant")?.proof.map(c=>c.evidence.id)).toEqual(["one","two"]);
 b.forget("two");expect(b.classify("Aster","plant")).toBeUndefined();
 });
 it("rejects unsupported modality and negation",()=>{
 const s=new Scholar();s.add({id:"a",revision:"1",text:"John is not a doctor.\nJohn is a former doctor and teacher.\nJohn might be a doctor.\nBGP uses TCP."});s.study();
 expect(s.about("John")).toEqual([]);expect(s.about("BGP")[0]?.object).toBe("tcp");
 });
 it("invalidates old revisions before replay",()=>{
 const s=new Scholar();s.add({id:"a",revision:"1",text:"BGP uses TCP."});s.study();
 s.add({id:"a",revision:"2",text:"BGP uses SCTP."});expect(s.about("BGP")).toEqual([]);
 s.study();expect(s.about("BGP")[0]?.object).toBe("sctp");
 });
});
