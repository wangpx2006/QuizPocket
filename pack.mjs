const text=s=>typeof s==="string" && !!s.trim();
const positive=n=>Number.isSafeInteger(n)&&n>0;
export function pack({edition,questions}){
 if(!text(edition)||!Array.isArray(questions)) throw Error("题库格式错误");
 const ids=new Set(), result=[];
 for(const q of questions){
  if(q.status!=="active"||q.reviewed!==true||q.distribution!=="approved") continue;
  if(!text(q.permissionRef)) throw Error("缺少授权记录编号");
  const {id,version,subject,chapter,chapterTitle,type,stem,options,answer,explanation,mechanism,pitfall,tags=[],groupId,material}=q;
  const keys=Object.keys(options||{}).sort();
  if(![id,subject,chapterTitle,stem,answer,explanation,mechanism,pitfall].every(text)
   || !positive(version)||!positive(chapter)||ids.has(id)||!["A","B"].includes(type)
   || (type==="B"&&!text(groupId))||[groupId,material].some(v=>v!==undefined&&!text(v))
   || !Array.isArray(tags)||!tags.every(text)||!keys.includes(answer)||keys.length<2
   || !keys.every((k,i)=>k==="ABCDE"[i]&&text(options[k]))) throw Error("题目字段错误或重复 ID，位置 "+(result.length+1));
  ids.add(id);
  result.push({id,version,subject,chapter,chapterTitle,type,stem,options,answer,explanation,mechanism,pitfall,tags,groupId,material});
 }
 if(!result.length)throw Error("没有符合审校和分发条件的题目");
 if(/https?:|file:|[a-z]:\\\\|[\w.+-]+@[\w.-]+\.[a-z]+/i.test(JSON.stringify([edition,result])))throw Error("题库含链接、路径或邮箱，请先核对");
 return {edition,questions:result};
}
