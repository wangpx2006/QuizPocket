import {readFileSync,writeFileSync,mkdirSync,copyFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {pack} from "./pack.mjs";

const bank=pack(JSON.parse(readFileSync(process.argv[2] || "../QuizPocket-Bank/medical.json","utf8")));
const files=["index.html","icon-192.png","icon-512.png","app.mjs","controls.mjs","engine.mjs","quiz.mjs","ui.mjs","manifest.webmanifest","quiz.css","shell.css"];
mkdirSync("dist",{recursive:true});
for(const name of files) copyFileSync("public/"+name,"dist/"+name);
writeFileSync("dist/bank.json",JSON.stringify(bank));
files.push("bank.json");
const worker=readFileSync("worker.js","utf8");
const hash=createHash("sha256").update(worker);
for(const name of files) hash.update(name).update(readFileSync("dist/"+name));
const revision=hash.digest("hex").slice(0,20);
writeFileSync("dist/sw.js","const revision="+JSON.stringify(revision)+",files="+JSON.stringify(files)+";\n"+worker);
console.log(bank.edition,bank.questions.length,"题",revision);
