import {ask,toast,modal,place} from "./controls.mjs";
const modes={practice:"章节练习",exam:"独立考核"};
const filters={all:"全部题目",new:"未做题",review:"错题与不确定题",wrong:"错题复练",uncertain:"不确定题"};

let request;

// One ordered outbox per tab. Retain only the choice and operation identity across reloads.
const outboxKey="quizpocket.practice.pending.v1:"+new URL(".",location.href).pathname;
let queue=[],writing,notice,problem;
try{queue=JSON.parse(sessionStorage.getItem(outboxKey)||"[]")}catch{}
function remember(){
 try{
  if(queue.length)sessionStorage.setItem(outboxKey,JSON.stringify(queue));
  else sessionStorage.removeItem(outboxKey);
 }catch{/* Storage may be disabled. The unload guard still protects pending writes. */}
 notice?.();
}
function guard(event){event.preventDefault();event.returnValue=true}
async function drain(){
 while(queue.length){
  const op=queue[0];
  try{
   await request(op);
  }catch(error){
   if(error.status===404)throw Object.assign(error,{missing:op});
   if(error.status!==409)throw error;
   // Another tab may have advanced the revision. Never replace an existing answer.
   const saved=await request({action:"get",id:op.id}).catch(e=>{
    if(e.status===404)e.missing=op;
    throw e;
   });
   const item=saved.items[op.index];
   if(op.action==="submit"&&!item.graded&&op.revision!==saved.revision){
    op.revision=saved.revision;remember();continue;
   }
   if(!item.graded||op.action==="submit"&&item.choice!==op.choice)
    throw Object.assign(Error("第 "+(op.index+1)+" 题保存冲突。本页 "+(op.choice||"未选")+"，本机已存 "+(item.choice||"未选")+"。"),{conflict:op});
   if(op.uncertain&&!item.uncertain)await request({...op,action:"mark",revision:saved.revision});
  }
  queue.shift();remember();
 }
}
export function flushPractice(){
 if(writing)return writing;
 if(!queue.length)return Promise.resolve();
 window.addEventListener("beforeunload",guard);
 problem=null;notice?.();
 writing=drain().catch(e=>{problem=e;throw e}).finally(()=>{
  writing=null;
  if(!queue.length)window.removeEventListener("beforeunload",guard);
  notice?.();
 });
 return writing;
}
function enqueue(op){
 queue.push(op);remember();
 flushPractice().catch(()=>{});
}
export function quizPage(id,courses,{node,add,link,dated,chapterHeading,progress,request:localRequest}){
 request=localRequest;
 const summaryText=s=>(s.finished?"答对 "+s.correct:"已完成 "+s.answered)+" / "+s.total+" 题"+(s.viewed?"　未作答 "+s.viewed:"");
 const page=node("div",null,"page quiz");
 const card=(...children)=>add(node("div",null,"surface wb"),...children);
 const row=(...children)=>add(node("div",null,"wb-row"),...children);
 const hint=text=>node("p",text,"muted");
 const button=(text,fn,cls="wb-action")=>{
  const b=node("button",text,cls);
  b.type="button";
  b.onclick=fn;
  return b;
 };
 const check=(text,checked,fn)=>{
  const input=node("input");
  input.type="checkbox";input.checked=checked;
  input.onchange=()=>fn(input.checked);
  return add(node("label",null,"q-check"),input,typeof text==="string"?node("span",text):text);
 };
 const select=options=>{
  const el=node("select");
  for(const [k,v] of Object.entries(options))el.add(new Option(v,k));
  return el;
 };
 const field=(name,input)=>add(node("label",name),input);
 const preset=id?.startsWith("new?")?new URLSearchParams(id.slice(4)):null;
 if(preset)id="";
 const sync=hint("");
 sync.setAttribute("role","status");
 notice=()=>{
  sync.className=problem?"q-error q-sync":"muted q-sync";
  sync.replaceChildren();
  if(problem?.missing){
   const op=problem.missing;
   sync.append("本机找不到这次练习，无法保存。",button("重试保存",()=>flushPractice().catch(()=>{})),
    button("清除本次待保存记录",async()=>{
     if(!await ask("仅清除此练习在当前设备上未能保存的作答，其他练习不受影响。","确认清除"))return;
     if(queue[0]!==op||writing)return;
     queue=queue.filter(x=>x.id!==op.id);problem=null;remember();
     if(!queue.length)window.removeEventListener("beforeunload",guard);
     flushPractice().then(()=>{history.replaceState(null,"","#quiz");location.reload()}).catch(()=>{});
    }));
  }else if(problem?.conflict){
   const op=problem.conflict;
   sync.append(problem.message,button("采用本机已存答案并继续保存",()=>{
    if(queue[0]!==op||writing)return;
    queue.shift();problem=null;remember();
    if(!queue.length)window.removeEventListener("beforeunload",guard);
    flushPractice().then(()=>location.reload()).catch(()=>{});
   }));
  }else if(problem)sync.append("有 "+queue.length+" 条记录尚未保存　"+problem.message,
    button("重试保存",()=>flushPractice().catch(()=>{})));
  else if(queue.length)sync.textContent="正在保存 "+queue.length+" 条记录…";
 };
 notice();
 const status=hint("");
 status.setAttribute("role","status");
 page.append(status,sync);
 let busy=false;
 async function run(payload,onSuccess){
  if(busy)return;
  busy=true;
  const action=payload.action;
  let failed=false;
  const saving=["save","submit","mark","finish"].includes(action);
  status.className="muted";
  status.replaceChildren(saving?"保存中…":"正在读取…");
  const body=page.querySelector(".q-controls");
  if(body)body.inert=true;
  try{
   if(action==="start"||action==="home")await flushPractice();
   const data=await request(payload);
   if(!page.isConnected)return;
   status.textContent=saving?"已保存":"";
   onSuccess(data);
  }catch(e){
   failed=true;
   status.className="q-error";
   const msg=e instanceof TypeError||e instanceof SyntaxError?"本机数据读取异常，请重试。":e.message;
   status.replaceChildren((saving?"尚未确认保存　":"")+msg," ",button("重试",()=>run(payload,onSuccess)));
   if(id)status.append(" ",button("重读记录",()=>location.reload())," ",link("#quiz","返回刷题","wb-link"));
   status.scrollIntoView({block:"center"});
  }finally{
   busy=false;
   // Do not let navigation conceal a local choice until it has been saved.
   if(body)body.inert=saving&&failed;
  }
 }

 async function deleteSession(s,summary){
  if(busy||!await ask(summary+"\n\n删除后无法恢复。本次作答、成绩和标记将一并移除，统计按其余记录重算。题库不变。","确认删除"))return;
  if(busy||!page.isConnected)return;
  busy=true;
  page.inert=true;
  let message;
  try{
   await flushPractice();
   const result=await request({action:"deleteSession",id:s.id,revision:s.revision});
   message=result.deleted===s.id?"已删除这次记录":"请核对最新记录";
  }catch(error){
   message=[404,409].includes(error.status)?error.message:"未确认删除结果，请核对最新记录";
  }finally{
   busy=false;
   page.inert=false;

  }
  // Never retry a destructive request automatically, even if its response was lost.
  if(!page.isConnected)return;
  page.replaceChildren(status,sync);
  toast(message);
  await run({action:"home"},home);
 }

 function home({catalog,sessions}){
  status.textContent="";
  const records=finished=>{
   const list=sessions.filter(s=>s.finished===finished);
   if(!list.length)return;
   const box=card(node("h2",finished?"过往记录":"继续作答"));
   const groups=new Map();
   for(const s of list){
    if(!groups.has(s.subject)){
     const group=add(node("section",null,"q-subject"),node("h3",s.subject));
     groups.set(s.subject,group);
     box.append(group);
    }
    const group=groups.get(s.subject);
    const a=link("#quiz/"+encodeURIComponent(s.id),null,"q-record");
    const range=s.chapters?.length?"第"+s.chapters.join("、")+"章":"";
    const heading=node("strong",null,"q-record-title");
    if(range)heading.append(node("span",range,"ordinal"));
    heading.append(node("span",modes[s.mode]));
    const title=[s.subject,range,modes[s.mode]].filter(Boolean).join("　");
    const detail=dated.format(new Date(s.updatedAt))+"　"+summaryText(s);
    const meta=add(node("p",null,"muted q-record-meta"),...detail.split("　").map(part=>node("span",part)));
    a.setAttribute("aria-label",title+" "+detail+(finished?" 看解析":" 继续"));
    add(a,add(node("div"),heading,meta),node("span",finished?"看解析 ›":"继续 ›","wb-link"));
    if(!finished){group.append(a);continue}
    const remove=button("删除记录",()=>deleteSession(s,title+"\n"+detail),"q-delete");
    remove.setAttribute("aria-description",title+" "+detail);
    group.append(add(node("div",null,"q-history"),a,remove));
   }
   page.append(box);
  };
  page.replaceChildren(sync);

  if(!catalog.length)page.append(card(node("h2","暂无可练习的题目"),hint("当前题库为空。")));
  else{
   const subject=select(Object.fromEntries(catalog.map(c=>[c.subject,c.subject])));
   const source=select(filters),count=node("input"),mode=select(modes);
   count.type="number";count.min=1;count.placeholder="全部";
   const modeNote=hint(""),grid=node("div",null,"q-chapters");
   const summary=node("span");
   const trigger=add(button(null,openChapters,"nx-select"),summary);
   trigger.setAttribute("aria-haspopup","dialog");
   trigger.setAttribute("aria-expanded","false");
   trigger.setAttribute("aria-label","选择章节");
   const chapters=field("选择章节",trigger);

   let dialog,apply;
   function openChapters(){
    if(dialog)return;
    const previous=[...chosen];
    dialog=modal("nx-picker q-picker","选择章节");
    trigger.setAttribute("aria-expanded","true");
    const reset=button("重置",()=>{chosen.clear();refresh()},"wb-link");
    const cancel=button("取消",()=>dialog.close(),"wb-link");
    apply=button("确定",()=>dialog.close("apply"),"wb-primary");
    dialog.append(row(node("strong","选择章节")),grid,row(cancel,reset,apply));
    dialog.onclose=()=>{
     if(dialog.returnValue!=="apply"){
      chosen.clear();
      for(const n of previous)chosen.add(n);

     }
     dialog=null;
     trigger.setAttribute("aria-expanded","false");
     refresh();
    };
    refresh();
    dialog.showModal();
    place(dialog,trigger);
    grid.querySelector("input:checked")?.scrollIntoView({block:"nearest"});
   }
   let tag=preset?.get("tag")||"";
   const topic=row();
   const targeted=preset?.get("subject");
   const preferred=targeted||sessions[0]?.subject;
   if(catalog.some(c=>c.subject===preferred))subject.value=preferred;
   const wanted=preset?.getAll("chapter").map(Number)||[];
   const chosen=new Set(catalog.filter(c=>c.subject===targeted&&wanted.includes(c.chapter)).map(c=>c.chapter));

   if(targeted&&!chosen.size){
    page.append(card(hint("本章暂无可练习的题目。"),link("#quiz","查看其他章节","wb-link")));
    records(false);records(true);return;
   }

   let random=false,range=[];
   function clearTopic(){tag="";topic.replaceChildren();topic.hidden=true}
   if(targeted)page.append(link("#quiz","‹ 返回全部章节","wb-link"));
   if(tag)topic.append(node("strong","知识点　"+tag),button("取消筛选",()=>{clearTopic();refresh()},"wb-link"));
   else clearTopic();
   const start=button("开始练习",()=>{
    if(!count.validity.valid){toast("题量请填写正整数，或留空选择全部。");count.focus();return;}
    run({action:"start",subject:subject.value,filter:source.value,chapters:range,...(tag?{tag}:{}),
     mode:mode.value,random,...(count.value?{count:Number(count.value)}:{})},
     s=>{location.hash="quiz/"+encodeURIComponent(s.id)});
   },"wb-primary");
   function refresh(){
    const exam=mode.value==="exam";
    modeNote.textContent=exam?"答完后交卷，统一显示成绩与逐题解析。":"点击选项立即批改，也可不作答直接查看解析。";
    start.textContent=exam?"开始考核":"开始练习";
    const key=source.value==="all"?"count":source.value;
    const visible=catalog.filter(c=>c.subject===subject.value).sort((a,b)=>a.chapter-b.chapter);
    const byNumber=courses.get(subject.value);

    function recount(){
     range=visible.filter(c=>!chosen.size||chosen.has(c.chapter)).map(c=>c.chapter);
     const n=visible.reduce((sum,c)=>sum+(range.includes(c.chapter)?c[key]:0),0);
     const title=chosen.size===1?"第"+range[0]+"章":chosen.size?"已选 "+chosen.size+" 章":
      "全部章节";
     summary.textContent=title+(tag?"　按知识点筛选":"");
     trigger.setAttribute("aria-description",summary.textContent);
     if(dialog)apply.textContent="确定（"+(chosen.size||visible.length)+" 章）";
     start.disabled=!n;
     available.textContent=tag?"按知识点组卷":n?"可选 "+n+" 题":"当前范围暂无题目";
    }
    if(!dialog){recount();return}
    grid.replaceChildren();
    for(const c of visible){
     const chapter=byNumber.get(c.chapter);
     const name=chapterHeading(chapter||{number:c.chapter});
     const label=check(name,chosen.has(c.chapter),v=>{
      if(v)chosen.add(c.chapter);else chosen.delete(c.chapter);
      recount();
     });
     if(!tag)label.append(node("small",c[key]+" 题","q-count"));
     grid.append(label);
    }
    recount();
   }
   const available=node("span",null,"muted");
   const shortcuts=node("div",null,"q-review"),stats=node("div",null,"q-stats");
   const coverage=hint("");
   function refreshStats(){
    const rows=catalog.filter(c=>c.subject===subject.value).sort((a,b)=>a.chapter-b.chapter);
    const sum=key=>rows.reduce((n,c)=>n+c[key],0);
    coverage.textContent="已查看或作答 "+(sum("count")-sum("new"))+" / "+sum("count")+" 题";
    shortcuts.replaceChildren();
    for(const [key,label] of [["wrong","错题本"],["uncertain","不确定题"],["review","合并复测"]]){
     const n=sum(key);
     const item=button(null,()=>{
      chosen.clear();clearTopic();source.value=key;
      source.dispatchEvent(new Event("change"));
      start.focus({preventScroll:true});
      box.scrollIntoView({block:"start",behavior:"instant"});
     },"");
     item.disabled=!n;
     add(item,node("span",label),node("strong",n+" 题"));
     shortcuts.append(item);
    }
    stats.replaceChildren();
    for(const c of rows){
     const heading=chapterHeading(courses.get(c.subject).get(c.chapter));
     const {panel,load}=chapterPractice(c.subject,c.chapter,{node,add,link,analysisTime:t=>dated.format(new Date(t)),request,flushPractice});
     const detail=add(node("details"),add(node("summary"),heading,node("small",(c.count-c.new)+" / "+c.count)),panel);
     detail.ontoggle=()=>{if(detail.open)load()};
     stats.append(detail);
    }
   }
   subject.onchange=()=>{chosen.clear();clearTopic();refresh();refreshStats()};
   source.onchange=mode.onchange=refresh;
   refresh();
   const box=card(row(node("h2","新建练习"),available),row(field("课程",subject),field("题目范围",source)),chapters,topic,
    row(field("模式",mode),field("题量",count)),modeNote,row(check("随机组卷",false,v=>random=v),start));
   box.classList.add("q-controls");
   refreshStats();
   page.append(box,status,card(row(node("h2","刷题统计"),coverage),shortcuts,
    hint("按本课程的练习与考核记录去重。选上方题组，再开始练习或考核。"),stats));
  }
  records(false);records(true);
 }

 function show(s,i){
  const exam=s.mode==="exam";
  const pending=item=>exam?!item.choice:!item.graded;
  if(i==null)i=Math.max(0,s.items.findIndex(pending));
  const q=s.items[i];
  const title=s.finished?summaryText(s):modes[s.mode];
  const top=row(node("h2",title),link("#quiz",s.finished?"返回刷题":"退出并稍后继续","wb-link"));
  const controls=node("div",null,"q-controls");
  const state=hint("第 "+(i+1)+" / "+s.total+" 题　"+q.subject+"　第"+q.chapter+"章　"+q.type+" 型题");
  const box=card(top,progress(s.answered,s.total,"作答进度"),state);
  if(q.material)box.append(node("p",q.material,"q-text q-material"));
  const stem=node("h2",q.stem,"q-text q-stem");
  stem.tabIndex=-1;
  box.append(stem);
  const nav=node("div",null,"q-dock");
  const move=to=>{
   show(s,to);
   page.querySelector(".q-stem").focus({preventScroll:true});
   scrollTo({top:0,behavior:"instant"});
  };
  const jump=node("details");
  const numbers=node("div",null,"q-map");
  add(jump,node("summary"),numbers);
  const identity={id:s.id,index:i};
  function merge({item,...summary}){
   Object.assign(s,summary);
   Object.assign(q,item);
  }
  function saveChoice(choice,uncertain){
   if(busy||q.graded)return;
   q.choice=choice;q.uncertain=uncertain;
   const op={...identity,action:exam?"save":"submit",compact:true,revision:s.revision,choice,uncertain};
   if(exam){
    update();
    run(op,next=>{
     s.revision=next.revision;s.answered=next.answered;
     box.querySelector("progress").value=next.answered;
     update();
    });
    return;
   }
   q.graded=true;q.correct=choice?q.answer===choice:null;
   s.revision++;s.answered++;
   if(!choice)s.viewed=(s.viewed||0)+1;
   if(s.answered===s.total){
    s.finished=true;s.correct=s.items.filter(a=>a.correct).length;
    top.firstChild.textContent=summaryText(s);
    top.lastChild.textContent="返回刷题";
   }
   box.querySelector("progress").value=s.answered;
   enqueue(op);
   feedbackPanel();update();
   requestAnimationFrame(()=>{
    if(!box.isConnected)return;
    const result=box.querySelector(".q-result").getBoundingClientRect();
    const shift=Math.min(result.top-76,result.bottom+112-nav.getBoundingClientRect().top);
    if(shift>0)scrollBy({top:shift,behavior:"instant"});
   });
  }
  const choices=[];
  for(const [key,value] of Object.entries(q.options)){
   const option=button(null,()=>saveChoice(key,q.uncertain),"q-option");
   option.disabled=q.graded;
   add(option,node("b",key),node("span",value,"q-text"));
   choices.push([key,option]);box.append(option);
  }
  if(!q.graded){
   if(exam)box.append(check("不确定",q.uncertain,v=>saveChoice(q.choice,v)));
   else if(q.choice)box.append(hint("已恢复上次选择，点击选项即可批改。"));
  }else feedbackPanel();
  function feedbackPanel(){
   for(const [key,option] of choices){
    option.disabled=true;
    if(key===q.answer)option.append(node("small","正确答案"));
    if(key===q.choice&&!q.correct)option.append(node("small","我的答案"));
   }
   const resultText=!q.choice?"未作答　不确定":q.correct?"答对了":"答错了";
   const result=node("h2",resultText,!q.choice?"q-neutral":q.correct?"q-right":"q-error");
   const mark=button("标为不确定",()=>{
    const op={...identity,action:"mark",compact:true,revision:s.revision,uncertain:true};
    function marked(){
     mark.replaceWith(hint("已标记不确定"));update();
    }
    if(exam)return run(op,next=>{merge(next);marked()});
    q.uncertain=true;s.revision++;enqueue(op);marked();
   },"wb-action");
   const heading=row(result);
   if(!q.uncertain)heading.append(mark);
   else if(q.choice)heading.append(hint("已标记不确定"));
   const summary=add(node("div",null,"q-result"),heading,
    node("strong","我的答案 "+(q.choice||"未选择")+"　正确答案 "+q.answer));
   summary.setAttribute("role","status");
   const feedback=add(node("section",null,"q-feedback"),summary);
   for(const [label,text,cls] of [["答案解析",q.explanation,"q-rationale"],["核心机制",q.mechanism,"q-mechanism"],["易错辨析",q.pitfall,"q-pitfall"]])
    if(text)feedback.append(add(node("section",null,cls),node("h3",label),node("p",text,"q-text")));
   if(q.tags?.length){
    const more=add(node("details",null,"q-more"),node("summary","知识点"));
    more.append(add(node("div",null,"q-tags"),...q.tags.map(t=>node("span",t))));

    feedback.append(more);
   }
   box.append(feedback);
  }
  jump.ontoggle=()=>{if(jump.open)drawMap()};
  function drawMap(){
   numbers.replaceChildren(...s.items.map((item,n)=>{
    const b=button((n+1)+(item.uncertain?" ?":""),()=>move(n),"q-number");
    if(item.graded&&item.choice){
     b.textContent+=item.correct?" ✓":" ×";
     b.classList.add(item.correct?"q-correct":"q-missed");
    }else if(item.choice)b.classList.add("q-chosen");
    if(n===i)b.setAttribute("aria-current","step");
    return b;
   }));
  }
  function update(){
   for(const [key,option] of choices){
    option.setAttribute("aria-pressed",String(q.choice===key));
    if(q.graded)option.classList.add(q.answer===key?"q-correct":q.choice===key?"q-missed":"q-other");
   }
   const count=s.items.filter(pending).length;
   jump.firstChild.textContent="答题卡　"+(s.finished?"已完成":"还剩 "+count+" 题");
   if(jump.open)drawMap();
   nav.replaceChildren();
   if(i)nav.append(button("上一题",()=>move(i-1)));
   if(!exam&&!q.graded){
    nav.append(button("不确定，查看答案",()=>saveChoice("",true),"wb-primary"));
    return;
   }
   const ready=exam&&!s.finished&&!count;
   if(i+1<s.total)nav.append(button("下一题",()=>move(i+1),ready?"wb-action":"wb-primary"));
   else if(count&&s.items.some((a,n)=>pending(a)&&n!==i))
    nav.append(button("继续未答题",()=>move(s.items.findIndex((a,n)=>pending(a)&&n!==i)),"wb-primary"));
   if(ready)nav.append(button("交卷并批改",()=>run({action:"finish",id:s.id,revision:s.revision},next=>{
    show(next,0);scrollTo(0,0);
   }),"wb-primary"));
   if(s.finished&&i===s.total-1)nav.append(link("#quiz","返回刷题","wb-primary"));
  }
  update();
  controls.append(box,card(jump),nav);
  page.replaceChildren(controls,status,sync);
 }
 if(id){
   status.textContent="正在读取…";
   const open=()=>flushPractice().then(()=>{if(page.isConnected)run({action:"get",id},s=>show(s))})
    .catch(()=>status.replaceChildren("请先保存待处理记录。",button("重新打开",open)));
   open();
 }else run({action:"home"},home);
 return page;
}

function practiceURL(subject,chapter,tag){
 const params=new URLSearchParams({subject,chapter});
 if(tag)params.set("tag",tag);
 return "#quiz/new?"+params;
}

const percent=n=>Number.isFinite(n)?n+"%":"—";

// Only the chapter the learner opens needs an aggregate query.
function chapterPractice(subject,chapter,{node,add,link,analysisTime,request,flushPractice}){
 const panel=node("section",null,"chapter-practice");
 let started=false;
 const practice=(label,tag)=>link(practiceURL(subject,chapter,tag),label,"wb-link");
 function render({total,attempted,coverage,firstAccuracy,recentAccuracy,wrong,uncertain,tags,sessions}){
  const title=add(node("div",null,"practice-line"),node("h3","刷题成绩"));
  if(total)title.append(practice("练习本章 ›"));
  panel.replaceChildren(title);
  if(!total)panel.append(node("p","本章暂无题目。","muted"));
  if(total||attempted){
   const metrics=node("dl",null,"practice-metrics");
   for(const [name,value] of [["已刷题数",attempted+" / "+total],["题库覆盖率",percent(coverage)],
    ["首次作答正确率",percent(firstAccuracy)],["最近练习正确率",percent(recentAccuracy)],["错题",wrong+" 题"],["不确定题",uncertain+" 题"]]){
    metrics.append(add(node("div"),node("dt",name,"muted"),node("dd",value)));
   }
   add(panel,metrics,node("p","仅统计普通练习。已刷、错题和不确定题分别按题去重，最近练习取本章最近一次有作答的练习。","muted"));
  }
  if(tags.length){
   add(panel,node("h3","知识点表现　错误较多的优先"));
   const entries=tags.map(t=>{
    const a=practice(null,t.tag);
    a.className="practice-entry";
    return add(a,add(node("div",null,"practice-line"),node("strong",t.tag),node("span","针对练习 ›","wb-link")),
     node("p","作答 "+t.attempts+" 次　错 "+t.errors+" 次　正确率 "+percent(t.accuracy)+"　不确定 "+t.uncertain+" 题","muted"));
   });
   add(panel,...entries.slice(0,5));
   if(entries.length>5)panel.append(add(node("details",null,"review-items"),node("summary","其他 "+(entries.length-5)+" 个知识点"),...entries.slice(5)));
  }
  if(sessions.length){
   const records=add(node("details",null,"review-items"),node("summary","历次练习与独立考核　"+sessions.length+" 次"));
   for(const s of sessions){
    const a=link("#quiz/"+encodeURIComponent(s.id),null,"practice-entry");
    add(records,add(a,add(node("div",null,"practice-line"),node("strong",(s.mode==="exam"?"独立考核":"普通练习")+"　"+analysisTime(s.updatedAt)),node("span",s.finished?"看解析 ›":"继续 ›","wb-link")),
     node("p","本章答对 "+s.correct+" / "+s.attempts+" 题　正确率 "+percent(s.accuracy)+"　不确定 "+s.uncertain+" 题"+(s.viewed?"　仅查看 "+s.viewed+" 题":""),"muted")));
   }
   panel.append(records);
  }
 }
 async function load(){
  if(started)return;
  started=true;
  panel.replaceChildren(node("p","正在读取本章刷题记录…","muted"));
  let waiting=true;
  try{
   await flushPractice();
   waiting=false;
   render(await request({action:"chapterStats",subject,chapter}));
  }catch{
   started=false;
   if(waiting)panel.replaceChildren(link("#quiz","练习尚未确认保存，返回刷题重试 ›","wb-link"));
   else{
    const retry=node("button","重新读取","wb-action");
    retry.type="button";retry.onclick=load;
    panel.replaceChildren(node("p","未能读取本章刷题记录。","muted"),retry);
   }
  }
 }
 return {panel,load};
}
