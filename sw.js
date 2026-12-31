const revision="7d7ae706152109adb964",files=["index.html","icon-192.png","icon-512.png","app.mjs","controls.mjs","engine.mjs","quiz.mjs","ui.mjs","manifest.webmanifest","quiz.css","shell.css","bank.json"];
const prefix="quizpocket:"+self.registration.scope+":";
const current=prefix+revision;
const home=new URL("index.html",self.registration.scope).href;
self.addEventListener("install",event=>event.waitUntil((async()=>{
 const cache=await caches.open(current);
 try{
  await cache.addAll(files.map(file=>new Request(new URL(file,self.registration.scope),{cache:"reload"})));
 }catch(error){await caches.delete(current);throw error}
})()));
self.addEventListener("activate",event=>event.waitUntil((async()=>{
 for(const name of await caches.keys()) if(name.startsWith(prefix)&&name!==current) await caches.delete(name);
 await self.clients.claim();
})()));
self.addEventListener("fetch",event=>{
 const request=event.request;
 if(request.method!=="GET"||!request.url.startsWith(self.registration.scope))return;
 event.respondWith(caches.open(current).then(async cache=>
  await cache.match(request.mode==="navigate"?home:request,{ignoreSearch:true}) || fetch(request)
 ));
});
