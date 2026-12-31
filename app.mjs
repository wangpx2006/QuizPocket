import {mount} from "./ui.mjs";
import {createRequest} from "./engine.mjs";

const root=document.querySelector("#app"), badge=document.querySelector("#ready");
async function offline(){
 try{
  const registration=await navigator.serviceWorker.register("./sw.js",{updateViaCache:"none"});
  const notice=()=>{badge.textContent="更新已就绪，关闭全部窗口后重开"};
  registration.addEventListener("updatefound",()=>{
   const worker=registration.installing;
   worker?.addEventListener("statechange",()=>{
    if(worker.state==="installed" && navigator.serviceWorker.controller) notice();
    if(worker.state==="redundant" && !registration.active) badge.textContent="离线缓存失败，请联网刷新";
   });
  });
  await navigator.serviceWorker.ready;
  badge.textContent="可离线使用";
  if(registration.waiting) notice();
 }catch{badge.textContent="未启用离线缓存"}
}
offline();
try{
 const response=await fetch("./bank.json",{cache:"no-store"});
 if(!response.ok) throw Error();
 const {questions,edition}=await response.json();
 document.querySelector("#edition").textContent=edition+"　"+questions.length+" 题";
 await mount(root,questions,createRequest(questions));
}catch{
 root.textContent="无法打开题库或本地存储。请确认浏览器允许保存网站数据，再联网刷新。";
}
