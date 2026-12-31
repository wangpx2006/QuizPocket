import {installControls} from "./controls.mjs";
import {quizPage} from "./quiz.mjs";

const node=(tag,value,cls)=>{const e=document.createElement(tag);if(value!=null)e.textContent=value;if(cls)e.className=cls;return e};
const add=(p,...c)=>(p.append(...c),p);
function link(url,text,cls){const a=node("a",text,cls);a.href=url;return a}
function progress(n,total,name){const bar=node("progress");bar.max=Math.max(1,total);bar.value=n;bar.setAttribute("aria-label",name);return bar}
const dated=new Intl.DateTimeFormat("zh-CN",{dateStyle:"short",timeStyle:"short"});
const chapterNumber=r=>"第"+r.number+"章";
const chapterHeading=r=>add(node("span",null,"chapter-heading"),node("span",chapterNumber(r),"ordinal"),r.title||"");

export function mount(root,questions,request){
 const courses=new Map();
 for(const {subject,chapter,chapterTitle} of questions){
  if(!courses.has(subject))courses.set(subject,new Map());
  courses.get(subject).set(chapter,{number:chapter,title:chapterTitle});
 }
 installControls();
 function render(){
  const id=location.hash.startsWith("#quiz/")?location.hash.slice(6):"";
  document.body.classList.toggle("quiz-session",!!id&&!id.startsWith("new?"));
  root.replaceChildren(quizPage(id,courses,{node,add,link,dated,chapterHeading,progress,request}));
  window.scrollTo(0,0);
 }
 window.addEventListener("hashchange",render);
 render();
}
