import test from "node:test";
import assert from "node:assert/strict";
import {pack} from "./pack.mjs";
const q={id:"a",version:1,status:"active",reviewed:true,distribution:"approved",permissionRef:"internal",
 subject:"计算",chapter:1,chapterTitle:"加法",type:"A",stem:"1+2",options:{A:"3",B:"4"},answer:"A",explanation:"相加得3",mechanism:"加法",pitfall:"数错",source:"private"};
const run=(...questions)=>pack({edition:"示例",questions});
test("隔离、待审、未授权、内部来源和许可凭据不进入安装包",()=>{
 const bank=run(q,{...q,status:"review"},{...q,reviewed:false},{...q,distribution:null});
 assert.equal(bank.questions.length,1);
 assert.doesNotMatch(JSON.stringify(bank),/private|internal/);
});
test("空库、无授权编号、缺解析、无效答案、重复和私人链接中止构建",()=>{
 for(const invalid of [{status:"review"},{permissionRef:null},{explanation:""},{answer:"Z"},{stem:"https://example.invalid"}])
  assert.throws(()=>run({...q,...invalid}));
 assert.throws(()=>run(q,q));
});
