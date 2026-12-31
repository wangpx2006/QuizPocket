import {mount} from "./ui.mjs";
import {createRequest} from "./engine.mjs";

const root=document.querySelector("#app"), badge=document.querySelector("#ready");
const card=document.querySelector("#install"), install=document.querySelector("#install-now");
const help=document.querySelector("#install-help"), link=document.querySelector("#install-link");
const ua=navigator.userAgent;
const apple=/iPad|iPhone|iPod/.test(ua)||(navigator.platform==="MacIntel" && navigator.maxTouchPoints>1);
const guide=apple
 ? "用 Safari 打开此页，点「分享」→「添加到主屏幕」。如有「作为网页 App 打开」，请开启后点「添加」。"
 : /Android/.test(ua)
 ? "用 Chrome 打开此页，点右上角菜单，选择「添加到主屏幕」或「安装应用」。"
 : "用 Chrome 或 Edge 打开此页，点地址栏右侧的安装图标，或从浏览器菜单选择安装此应用。";
let pending, installed=matchMedia("(display-mode: standalone)").matches || navigator.standalone===true;
function showInstall(){
 card.hidden=location.hash!=="#install";
 link.hidden=installed || !card.hidden;
 install.hidden=installed || !pending;
 help.textContent=installed ? "口袋刷题已安装，可以直接开始练习。"
  : pending ? "点击「立即安装」，再按浏览器提示确认。" : guide;
 if(!card.hidden) window.scrollTo(0,0);
}
window.addEventListener("hashchange",showInstall);
window.addEventListener("beforeinstallprompt",event=>{
 event.preventDefault();
 pending=event;
 showInstall();
});
window.addEventListener("appinstalled",()=>{
 installed=true;
 pending=null;
 showInstall();
});
install.onclick=async()=>{
 if(!pending)return;
 const prompt=pending;
 pending=null;
 install.hidden=true;
 try{
  await prompt.prompt();
  const choice=await prompt.userChoice;
  if(!installed)help.textContent=choice.outcome==="accepted" ? "已确认安装，请等待浏览器完成。" : guide;
 }catch{if(!installed)help.textContent=guide}
};
showInstall();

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
