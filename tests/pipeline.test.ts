import {describe,it,expect} from "vitest";
import {StudyPipeline} from "../src/developmental/pipeline";
describe("integrated study",()=>{
 it("transfers novel multi-word concepts and invalidates source changes",()=>{
 const a=new StudyPipeline(false),b=new StudyPipeline();
 const q={subject:"blue tor",predicate:"member" as const,object:"zeta class"};
 for(const p of [a,b]){
 p.study({id:"1",revision:"1",text:"Blue tor is a member of alpha class."});
 p.study({id:"2",revision:"1",text:"Alpha class is a subclass of zeta class."});
 }
 expect(a.answer(q).state).toBe("unknown");
 expect(b.answer(q).state).toBe("candidate");
 b.study({id:"2",revision:"2",text:"Alpha class is not a subclass of zeta class."});
 expect(b.answer(q).state).toBe("unknown");
 });
 it("does not silently override direct negative reports",()=>{
 const p=new StudyPipeline();
 p.study({id:"1",revision:"1",text:"Tor is a member of alpha.\nAlpha is a subclass of zeta.\nTor is not a member of zeta."});
 expect(p.answer({subject:"tor",predicate:"member",object:"zeta"}).state).toBe("conflicting");
 });
});
