// One transaction per action keeps revision checks atomic across tabs.
// Store each question version once, so old sessions survive bank updates.
const result = req => new Promise((resolve,reject)=>{
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(req.error);
});

function localStore(){
  const open=indexedDB.open("quiz-pocket:"+new URL(".",location.href).pathname,1);
  open.onupgradeneeded=()=>{
    open.result.createObjectStore("sessions",{keyPath:"id"});
    open.result.createObjectStore("questions");
  };
  const ready=result(open);
  return async (write,run)=>{
    const db=await ready;
    const tx=db.transaction(["sessions","questions"],write?"readwrite":"readonly");
    const sessions=tx.objectStore("sessions"), questions=tx.objectStore("questions");
    const done=new Promise((resolve,reject)=>{
      tx.oncomplete=resolve;
      tx.onabort=()=>reject(tx.error || Error("本地存储失败，请检查可用空间。"));
    });
    try {
      const value=await run({
        all:()=>result(sessions.getAll()),
        get:id=>result(sessions.get(id)),
        put:s=>result(sessions.put(s)),
        delete:id=>result(sessions.delete(id)),
        snapshot:(key,q)=>result(questions.put(q,key)),
        read:key=>result(questions.get(key))
      });
      await done;
      return value;
    } catch(error) {
      try { tx.abort(); } catch {}
      await done.catch(()=>{});
      throw error;
    }
  };
}

export function createRequest(questions,transaction=localStore()){
  const bank=questions.filter(q=>q.status===undefined || q.status==="active")
    .map(q=>({tags:[],version:1,...q}));
  return async op=>{
    const write=!["home","get","chapterStats","scopeStats"].includes(op.action);
    return transaction(write,tx=>{
      switch(op.action){
        case "home": return home(tx,bank,op.practiceOnly);
        case "start": return start(tx,bank,op);
        case "chapterStats": return chapterStats(tx,bank,op);
        case "scopeStats": return scopeStats(tx,bank,op);
        case "deleteSession": case "get": case "save": case "submit": case "mark": case "finish":
          return resume(tx,op);
        default: check(false,"操作无效。");
      }
    });
  };
}

const modes = ["practice","exam"];
const filters = ["all","new","wrong","uncertain","review"];
const now = () => new Date().toISOString();
const validChapters = chapters => Array.isArray(chapters) && chapters.every(x=>Number.isSafeInteger(x) && x>0);
function check(ok,message,status=400) {
  if (!ok) throw Object.assign(new RangeError(message),{status});
}

function history(sessions,practiceOnly){
  const map=new Map();
  for(const s of sessions) for(const a of s.items){
    if(!a.graded)continue;
    if(!map.has(a.id))map.set(a.id,{wrong:false,uncertain:false,review:false});
    if(practiceOnly && s.mode!=="practice")continue;
    const flags=map.get(a.id);
    flags.wrong ||= a.correct===false;
    flags.uncertain ||= a.uncertain;
    flags.review=flags.wrong || flags.uncertain;
  }
  return map;
}
const eligible = (map,id,f) => f==="all" || (f==="new" ? !map.has(id) : map.get(id)?.[f]);

async function home(tx,bank,practiceOnly=false){
  const sessions=await tx.all();
  const past=history(sessions,practiceOnly), rows=new Map();
  for(const {subject,chapter,id} of bank){
    const key=JSON.stringify([subject,chapter]);
    if(!rows.has(key))rows.set(key,{subject,chapter,count:0,new:0,wrong:0,uncertain:0,review:0});
    const row=rows.get(key);
    row.count++;
    for(const f of filters.slice(1))if(eligible(past,id,f))row[f]++;
  }
  return {
    catalog:[...rows.values()].sort((a,b)=>a.chapter-b.chapter || a.subject.localeCompare(b.subject)),
    sessions:sessions.map(({items,...summary})=>summary).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))
  };
}

// Randomize groups, never option identifiers. B subquestions remain adjacent.
async function start(tx,bank,{subject,chapters=[],filter="all",mode,random=false,count,tag,practiceOnly=false}) {
  check(typeof subject==="string" && subject.trim() && validChapters(chapters) && modes.includes(mode) && typeof practiceOnly==="boolean"
    && (tag===undefined || typeof tag==="string" && tag.trim()) && filters.includes(filter) && typeof random==="boolean" && (count===undefined || Number.isSafeInteger(count)&&count>0),"请核对组卷范围和题量。");
  const past = filter==="all" ? null : history(await tx.all(),practiceOnly);
  const groups = new Map();
  for (const q of bank) {
    if(q.subject!==subject || chapters.length && !chapters.includes(q.chapter) || tag && !q.tags.includes(tag))continue;
    if (!eligible(past,q.id,filter)) continue;
    const key = q.type==="B" ? "B/"+q.groupId : "A/"+q.id;
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(q);
  }
  const blocks = [...groups.values()];
  if (random) for (let i=blocks.length-1;i>0;i--) {
    const j = Math.floor(Math.random()*(i+1));
    [blocks[i],blocks[j]] = [blocks[j],blocks[i]];
  }
  const selected = blocks.flat().slice(0,count);
  check(selected.length,"当前范围没有符合条件的题目。");
  const items = selected.map(({id,version,chapter})=>({id,version,chapter,key:[id,version],choice:"",uncertain:false,graded:false}));
  const session = {id:crypto.randomUUID(),mode,filter,subject,random,tag,chapters:[...new Set(selected.map(q=>q.chapter))],
    total:items.length,answered:0,finished:false,revision:1,updatedAt:now(),items};
  await Promise.all(selected.map((q,i)=>tx.snapshot(items[i].key,q)));
  await tx.put(session);
  return present(session,selected);
}

// Explicit allowlist so future bank fields cannot accidentally disclose an answer.
function present(session,questions) {
  return {...session,items:session.items.map(({key,...a},i)=>{
    const {type,groupId,material,subject,chapter,tags,stem,options,answer,explanation,mechanism,pitfall,source} = questions[i];
    return {...a,type,groupId,material,subject,chapter,tags,stem,options,
      ...(session.mode==="practice" || a.graded ? {answer,explanation,mechanism,pitfall,source} : {})};
  })};
}
async function loadQuestions(tx,items){
  const rows=await Promise.all(items.map(a=>tx.read(a.key)));
  check(rows.every(Boolean),"题目版本暂时无法读取。",503);
  return rows;
}
function grade(a,q,time) {
  Object.assign(a,{graded:true,correct:a.choice ? a.choice===q.answer : null,gradedAt:time});
}
async function resume(tx,op) {
  check(typeof op.id==="string" && /^[a-f0-9-]{36}$/.test(op.id),"练习编号无效。");
  const s=await tx.get(op.id);
  check(s,"未找到这次练习。",404);
  if (op.action==="deleteSession") {
    check(s.finished,"只能删除已完成的刷题记录。",409);
    check(s.revision===op.revision,"记录已更新，请重新核对后再删除。",409);
    await tx.delete(op.id);
    return {deleted:op.id};
  }
  const compact = ["save","submit","mark"].includes(op.action) && op.compact===true;
  if(compact)check(Number.isSafeInteger(op.index) && op.index>=0 && op.index<s.total,"题号无效。");
  const questions=await loadQuestions(tx,compact?[s.items[op.index]]:s.items);
  if(op.action==="get")return present(s,questions);
  async function update(){
    const exam = s.mode==="exam", time = now();
    if (exam && op.action==="finish" && s.finished) return s;
    if (op.action==="mark") {
      const a = Number.isInteger(op.index) && s.items[op.index];
      check(a?.graded && op.uncertain===true,"只能为已批改的题目补充不确定标记。");
      if (a.uncertain) return s;
      check(s.revision===op.revision,"记录已更新，请重新打开本次练习。",409);
      // Preserve original selection, grade, answer time and session chronology.
      a.uncertain=true;
      a.markedAt=time;
      s.revision++;
      await tx.put(s);
      return s;
    }
    // Replay interrupted writes without scoring again.
    if ((op.action==="save" || (!exam && op.action==="submit")) && Number.isInteger(op.index)) {
      const a=s.items[op.index];
      if (a && a.graded===(op.action==="submit") && op.revision===s.revision-1 && a.choice===op.choice && a.uncertain===op.uncertain) return s;
    }
    check(!s.finished && s.revision===op.revision,"记录已更新，请重新打开本次练习。",409);
    if (op.action==="finish") {
      check(exam && s.items.every(a=>a.choice),"请先完成全部考题。");
      s.items.forEach((a,i)=>grade(a,questions[i],time));
    } else {
      const {index,choice,uncertain,action} = op;
      check(Number.isInteger(index) && index>=0 && index<s.total && typeof uncertain==="boolean"
        && typeof choice==="string" && (!choice || Object.hasOwn(questions[compact?0:index].options,choice)),"选项或题号无效。");
      const a = s.items[index];
      check(!a.graded,"这道题已提交。",409);
      Object.assign(a,{choice,uncertain,answeredAt:choice ? time : null});
      if (action==="submit") {
        check(!exam && (choice || uncertain),"请先选择答案或标记不确定，考核需整卷提交。");
        grade(a,questions[compact?0:index],time);
      }
    }
    s.answered = s.items.filter(a=>exam ? a.choice : a.graded).length;
    s.viewed = s.items.filter(a=>a.graded && !a.choice).length;
    s.finished = s.items.every(a=>a.graded);
    if (s.finished) s.correct = s.items.filter(a=>a.correct).length;
    s.updatedAt = time;
    s.revision++;
    await tx.put(s);
    return s;
  }
  const session=await update();
  if (compact && op.action==="save") return {revision:session.revision,answered:session.answered};
  if (compact) {
    const {items,...summary}=session;
    return {...summary,item:present({items:[items[op.index]]},questions).items[0]};
  }
  return present(session,questions);
}

const percent=(n,d)=>d ? Math.round(n*1000/d)/10 : null;

// Historical sessions retain the original grade and chapter. Resolve current
// tags by stable ID so correcting a tag also fixes targeted review.
async function chapterStats(tx,bank,{subject,chapter}) {
  const {subject:name,chapters,...stats}=await scopeStats(tx,bank,{subject,chapters:[chapter]});
  return {subject:name,chapter,...stats};
}
async function scopeStats(tx,bank,{subject,chapters}) {
  check(typeof subject==="string" && subject.trim() && validChapters(chapters) && chapters.length,"请选择课程与章节。");
  const active=new Map(bank.filter(q=>q.subject===subject && chapters.includes(q.chapter)).map(q=>[q.id,q.tags]));
  const graded=[];
  for(const s of await tx.all()){
    if(s.subject!==subject)continue;
    for(const a of s.items){
      if(!a.graded || !chapters.includes(a.chapter))continue;
      graded.push({session:s.id,mode:s.mode,finished:s.finished,id:a.id,
        correct:a.correct===null?null:Number(a.correct),uncertain:a.uncertain,gradedAt:a.gradedAt});
    }
  }
  graded.sort((a,b)=>a.gradedAt.localeCompare(b.gradedAt));
  const first=new Map(), wrong=new Set(), uncertain=new Set(), topics=new Map(), records=new Map();
  for(const {session,mode,finished,id,correct,uncertain:flag,gradedAt} of graded){
    if(!records.has(session))records.set(session,{
      id:session,mode,finished:!!finished,attempts:0,correct:0,uncertain:0,viewed:0
    });
    const row=records.get(session);
    row.updatedAt=gradedAt;
    if(flag)row.uncertain++;
    if(correct===null)row.viewed++;
    else {
      row.attempts++;
      row.correct+=correct;
      row.lastAnswered=gradedAt;
    }
    if(mode!=="practice" || !active.has(id))continue;
    if(correct!==null && !first.has(id))first.set(id,correct);
    if(correct===0)wrong.add(id);
    if(flag)uncertain.add(id);
    for(const tag of active.get(id)){
      if(!topics.has(tag))topics.set(tag,{tag,attempts:0,errors:0,marked:new Set()});
      const t=topics.get(tag);
      if(correct!==null)t.attempts++;
      if(correct===0)t.errors++;
      if(flag)t.marked.add(id);
    }
  }
  const tags=[...topics.values()].map(({tag,attempts,errors,marked})=>({
    tag,attempts,errors,accuracy:percent(attempts-errors,attempts),uncertain:marked.size
  })).sort((a,b)=>b.errors-a.errors || b.uncertain-a.uncertain || a.accuracy-b.accuracy || a.tag.localeCompare(b.tag));
  const sessions=[...records.values()].reverse().map(r=>({...r,accuracy:percent(r.correct,r.attempts)}))
    .sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
  const recent=sessions.filter(r=>r.mode==="practice" && r.attempts)
    .sort((a,b)=>b.lastAnswered.localeCompare(a.lastAnswered))[0];
  return {subject,chapters,total:active.size,attempted:first.size,coverage:percent(first.size,active.size),
    firstAccuracy:percent([...first.values()].reduce((sum,v)=>sum+v,0),first.size),
    recentAccuracy:recent?.accuracy ?? null,wrong:wrong.size,uncertain:uncertain.size,tags,sessions};
}
