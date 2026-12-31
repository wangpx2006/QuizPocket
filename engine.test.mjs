import test from "node:test";
import assert from "node:assert/strict";
import {createRequest} from "./public/engine.mjs";

function memory(){
  const sessions=new Map(), questions=new Map();
  return (_,run)=>run({
    get:id=>structuredClone(sessions.get(id)),
    put:s=>sessions.set(s.id,structuredClone(s)),
    delete:id=>sessions.delete(id),
    all:()=>structuredClone([...sessions.values()]),
    snapshot:(key,q)=>questions.set(JSON.stringify(key),structuredClone(q)),
    read:key=>structuredClone(questions.get(JSON.stringify(key)))
  });
}
const q={id:"a",type:"A",subject:"算术",chapter:1,stem:"1+1=?",options:{A:"2",B:"3"},answer:"A",tags:["加法"]};
const bank=[q,{...q,id:"b"},{...q,id:"c",chapter:2},{...q,id:"d",status:"review"}];
const start={action:"start",subject:q.subject,chapters:[1],mode:"practice"};
const op={action:"submit",compact:true,index:0,choice:"B",uncertain:false,revision:1};
const home={action:"home"};

test("错题、补标、查看答案、复练、统计和删除",async()=>{
  const ask=createRequest(bank,memory());
  const {id,total}=await ask(start);
  assert.equal(total,2);
  const wrong=await ask({...op,id});
  assert.equal(wrong.item.correct,false);
  assert.deepEqual(await ask({...op,id}),wrong);
  await assert.rejects(ask({action:"deleteSession",id,revision:2}),{status:409});
  await ask({...op,id,action:"mark",revision:2,uncertain:true});
  const shown=await ask({...op,id,index:1,choice:"",uncertain:true,revision:3});
  assert.equal(shown.item.correct,null);
  assert.equal(shown.finished,true);
  const stats=await ask({action:"chapterStats",subject:q.subject,chapter:1});
  assert.equal(stats.coverage,50);
  assert.equal(stats.firstAccuracy,0);
  assert.equal(stats.tags[0].errors,1);
  assert.equal(stats.sessions[0].viewed,1);
  assert.deepEqual((await ask(home)).catalog[0],{subject:q.subject,chapter:1,count:2,new:0,wrong:1,uncertain:2,review:2});
  for(const [filter,total] of [["wrong",1],["uncertain",2],["review",2]]){
    assert.equal((await ask({...start,filter,tag:"加法"})).total,total);
  }
  await assert.rejects(ask({...start,filter:"new"}));
  await ask({action:"deleteSession",id,revision:4});
  assert.equal((await ask(home)).catalog[0].new,2);
});

test("考核交卷后显示答案，按练习来源筛选",async()=>{
  const ask=createRequest(bank,memory());
  const {id,items}=await ask({...start,mode:"exam"});
  assert.equal(items[0].answer,undefined);
  await ask({...op,id,action:"save"});
  await assert.rejects(ask({action:"finish",id,revision:2}));
  await ask({...op,id,index:1,choice:"A",action:"save",revision:2});
  const done=await ask({action:"finish",id,revision:3});
  assert.equal(done.correct,1);
  assert.equal(done.items[0].answer,"A");
  assert.equal((await ask(home)).catalog[0].wrong,1);
  assert.equal((await ask({...home,practiceOnly:true})).catalog[0].wrong,0);
});

test("新版题库不改变旧卷，失效操作不能覆盖已保存的选择",async()=>{
  const tx=memory();
  const {id}=await createRequest([q],tx)(start);
  const ask=createRequest([{...q,version:2,answer:"B"}],tx);
  assert.equal((await ask(start)).items[0].answer,"B");
  assert.equal((await ask({...op,id})).item.answer,"A");
  await assert.rejects(ask({...op,id,choice:"A"}),{status:409});
  assert.equal((await ask({action:"get",id})).items[0].choice,"B");
});
