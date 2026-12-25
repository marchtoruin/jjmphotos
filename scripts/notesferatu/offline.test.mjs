import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,access} from 'node:fs/promises';
import vm from 'node:vm';
test('offline installation precaches every runtime asset with only local URLs',async()=>{
 const events={},cached=[];const root=new URL('../../public/notesferatu/',import.meta.url);const context={self:{addEventListener:(name,fn)=>events[name]=fn,skipWaiting:async()=>{}},caches:{open:async()=>({addAll:async list=>cached.push(...list)})},skipWaiting:async()=>{},URL,Promise};
 vm.runInNewContext(await readFile(new URL('sw.js',root),'utf8'),context);
 let done;events.install({waitUntil:p=>done=p});await done;
 assert.ok(cached.some(p=>p.startsWith('./app.js')));assert.ok(cached.some(p=>p.startsWith('./board.js')));assert.ok(cached.includes('./vendor/browser.js'));
 for(const path of cached){assert.ok(path.startsWith('./'));await access(new URL(path==='./'?'./index.html':path,root));}
 const manifest=JSON.parse(await readFile(new URL('manifest.webmanifest',root),'utf8'));assert.equal(manifest.scope,'./');assert.equal(manifest.start_url,'./');assert.equal(manifest.display,'standalone');
});
const scope='https://jjmphotos.com/notesferatu/';
async function loadWorker(){
 const events={},opened=[],state={skipped:false,claimed:false};
 const context={self:{addEventListener:(name,fn)=>events[name]=fn,registration:{scope},skipWaiting:async()=>{state.skipped=true;},clients:{claim:async()=>{state.claimed=true;}}},caches:{open:async name=>{opened.push(name);return {addAll:async()=>{}};},keys:async()=>['notesferatu-web-v3','notesferatu-web-v4','other-cache'],delete:async()=>true,match:async()=>undefined},fetch:async()=>{throw new Error('unused');},URL,Promise};
 vm.runInNewContext(await readFile(new URL('sw.js',new URL('../../public/notesferatu/',import.meta.url)),'utf8'),context);
 return {events,opened,state,context};
}
function request(path,mode='cors'){return {url:new URL(path,scope).href,method:'GET',mode};}
async function respond(worker,req){let response;worker.events.fetch({request:req,respondWith:p=>{response=p;}});return response===undefined?undefined:await response;}
test('the page pins relative assets to /notesferatu/ and registers the worker at that scope',async()=>{
 const root=new URL('../../public/notesferatu/',import.meta.url);
 const html=await readFile(new URL('index.html',root),'utf8');
 const baseAt=html.indexOf('<base href="/notesferatu/">');
 assert.ok(baseAt>0,'missing base tag');
 for(const tag of ['<link','<script'])assert.ok(html.indexOf(tag)>baseAt,tag+' appears before the base tag');
 for(const page of ['https://jjmphotos.com/notesferatu','https://jjmphotos.com/notesferatu/']){
  const doc=new URL(html.match(/<base href="([^"]+)">/)[1],page);
  for(const ref of ['./style.css?v=0.2.0','./app.js?v=0.2.0','./manifest.webmanifest','./assets/icon-192.png'])assert.ok(new URL(ref,doc).pathname.startsWith('/notesferatu/'),ref+' escaped /notesferatu/ from '+page);
 }
 const app=await readFile(new URL('app.js',root),'utf8');
 assert.ok(app.includes("navigator.serviceWorker.register('/notesferatu/sw.js',{scope:'/notesferatu/'})"));
});
test('install precaches v4 and activates immediately instead of waiting for open tabs',async()=>{
 const worker=await loadWorker();let done;worker.events.install({waitUntil:p=>done=p});await done;
 assert.deepEqual(worker.opened,['notesferatu-web-v4']);assert.equal(worker.state.skipped,true);
 const deleted=[];worker.context.caches.delete=async k=>{deleted.push(k);return true;};
 let activated;worker.events.activate({waitUntil:p=>activated=p});await activated;
 assert.deepEqual(deleted,['notesferatu-web-v3']);assert.equal(worker.state.claimed,true);
});
test('a new ?v= asset goes to the network instead of an older cached copy, and falls back only offline',async()=>{
 const worker=await loadWorker();
 const stale={body:'old'},fresh={body:'new'},exact={body:'exact'};
 const lookups=[];
 const cache={match:async(req,opts)=>{lookups.push(opts&&opts.ignoreSearch?'loose':'exact');if(opts&&opts.ignoreSearch)return stale;return req.url.endsWith('style.css?v=0.2.0')?exact:undefined;}};
 worker.context.caches.open=async()=>cache;
 let fetched=0;worker.context.fetch=async()=>{fetched++;return fresh;};
 assert.equal(await respond(worker,request('./style.css?v=0.2.0')),exact);assert.equal(fetched,0);
 assert.equal(await respond(worker,request('./app.js?v=0.3.0')),fresh);assert.equal(fetched,1);
 assert.deepEqual(lookups,['exact','exact']);
 worker.context.fetch=async()=>{throw new TypeError('offline');};
 assert.equal(await respond(worker,request('./app.js?v=0.3.0')),stale);
 cache.match=async()=>undefined;
 await assert.rejects(respond(worker,request('./app.js?v=0.3.0')),/offline/);
 assert.equal(await respond(worker,request('https://example.com/app.js')),undefined);
});