import {describe,it,expect} from "vitest";
import {MindBotV2,type Snapshot} from "../src/developmental/v2";
describe("V2 experimental slice",()=>{
 it("induces a reusable mapping and retains it across reopen",async()=>{
  let saved:Snapshot|null=null;
  const store={load:async()=>saved,save:async(s:Snapshot)=>{saved=s;}};
  const a=new MindBotV2(store);await a.open();
  for(const id of ["a","b","c"])await a.practice({id,positive:true,before:{relation:"owns",args:[id,"tool"]},after:{relation:"has",args:[id]}});
  const b=new MindBotV2(store);await b.open();
  expect(b.preview({relation:"owns",args:["new","item"]})).toEqual([{relation:"has",args:["new"]}]);
  expect(b.query({relation:"has",args:["new"]}).state).toBe("unknown");
  await b.practice({id:"counter",positive:false,before:{relation:"owns",args:["d","tool"]},after:{relation:"has",args:["d"]}});
  expect(b.candidates()).toEqual([]);
 });
 it("does not publish failed writes",async()=>{
  const b=new MindBotV2({load:async()=>null,save:async()=>{throw Error("disk");}});
  const atom={relation:"r",args:["a"]};
  await expect(b.study([{id:"f",source:"s",revision:"1",atom,negative:false}])).rejects.toThrow();
  expect(b.query(atom).state).toBe("unknown");
 });
 it("discards late teacher responses",async()=>{
  const b=new MindBotV2({load:async()=>null,save:async()=>{}});
  b.setMentor(async()=>[]);const pending=b.requestLesson({relation:"r",args:["a"]});b.setMentor();expect(await pending).toEqual([]);
 });
});
