import {describe,it,expect} from "vitest";
import {DevelopmentalLab} from "../src/developmental/lab";
function teach(lab:DevelopmentalLab,relation="drives"){
 for(const [subject,object] of [["Alice","Toyota"],["Bob","Honda"],["Carol","Ford"]]) lab.observe({text:subject+" drives "+object,relation,subject,object});
}
describe("developmental experiment",()=>{
 it("transfers to unseen names unlike frozen baseline",()=>{
 const learner=new DevelopmentalLab(), frozen=new DevelopmentalLab(false);
 teach(learner);teach(frozen);
 expect(learner.interpret("David drives Mazda")).toEqual({relation:"drives",subject:"david",object:"mazda"});
 expect(frozen.interpret("David drives Mazda")).toBeUndefined();
 });
 it("abstains on negation and ambiguity",()=>{
 const lab=new DevelopmentalLab();teach(lab);
 expect(lab.interpret("David never drives Mazda")).toBeUndefined();
 teach(lab,"owns");expect(lab.interpret("David drives Mazda")).toBeUndefined();
 });
 it("quarantines rejected constructions and clears memory",()=>{
 const lab=new DevelopmentalLab();teach(lab);lab.reject("David drives Mazda");
 expect(lab.interpret("Eve drives Kia")).toBeUndefined();
 lab.clear();expect(lab.stats().observations).toBe(0);
 });
});
