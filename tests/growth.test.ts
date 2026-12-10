import {describe,it,expect} from "vitest";
import {Growth} from "../src/developmental/growth";
describe("growth",()=>{
 it("consolidates only during sleep, composes and forgets",()=>{
 const g=new Growth();
 const ids=["Alice","Bob","Carol"].map((subject,i)=>g.observe({kind:"language",example:{subject,relation:"drives",object:["Ford","Honda","Toyota"][i],text:subject+" drives "+["Ford","Honda","Toyota"][i]}}));
 expect(g.interpret("David drives Mazda")).toBeUndefined();
 expect(g.sleep(2)).toBe(2);expect(g.interpret("David drives Mazda")).toBeUndefined();
 g.sleep();expect(g.compose({subject:"David",relation:"drives",object:"Mazda"})).toBe("David drives Mazda");
 const restored=Growth.restore(g.snapshot());expect(restored.stats()).toEqual(g.stats());
 expect(restored.forget(ids[0]!)).toBe(true);expect(restored.interpret("David drives Mazda")).toBeUndefined();
 expect(restored.associations("Alice")).toEqual([]);
 });
 it("learns a contextual act from feedback without claiming facts",()=>{
 const g=new Growth();expect(g.curiosity("achievement")).toBe(true);expect(g.curiosity("achievement")).toBe(false);
 for(let i=0;i<3;i++)g.observe({kind:"feedback",context:"achievement",act:"acknowledge",reward:1});
 g.sleep();expect(g.choose("achievement")).toBe("acknowledge");
 expect(g.choose("unseen")).toBe("clarify");
 });
 it("returns evidence chains rather than asserting transitivity",()=>{
 const g=new Growth();
 const a=g.observe({kind:"language",example:{subject:"A",relation:"links",object:"B",text:"A links B"}});
 const b=g.observe({kind:"language",example:{subject:"B",relation:"links",object:"C",text:"B links C"}});
 g.sleep();expect(g.path("A","links","C")).toEqual({kind:"observed-relation-chain",proof:[a,b]});
 g.forget(b!);expect(g.path("A","links","C")).toBeUndefined();
 });
});
