const {test}=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=name=>fs.readFileSync(path.join(__dirname,'../extension',name),'utf8');
const URL_BASE='https://raw.githubusercontent.com/Hazzz895/FckCensorData/main/tracks/';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function waitFor(fn){for(let i=0;i<100;i++){if(fn())return;await sleep(20)}throw Error('timeout')}
test('worker and page integration with simulated browser API and web player',async()=>{
 const store={}, changed=[], requests=[], listeners=[];
 const chrome={
  storage:{local:{get:async k=>typeof k==='string'?{[k]:store[k]}:Object.fromEntries(k.map(x=>[x,store[x]])),set:async items=>{const delta={};for(const k in items){delta[k]={oldValue:store[k],newValue:items[k]};store[k]=items[k]}for(const fn of changed)fn(delta,'local')}},onChanged:{addListener:fn=>changed.push(fn)}},
  runtime:{getURL:()=> 'chrome-extension://fixture/',onMessage:{addListener:fn=>listeners.push(fn)}}
 };
 let w;
 function mockFetch(url){requests.push(url);let payload;
  if(url.endsWith('list.json'))payload=JSON.stringify({tracks:{42:URL_BASE+'42',43:URL_BASE+'43'}});
  else if(url.endsWith('/42')){payload=new Uint8Array(512);payload.set([73,68,51])}
  else payload='<html>invalid</html>';
  const response=new Response(payload);Object.defineProperty(response,'url',{value:url});return Promise.resolve(response);
 }
 w=vm.createContext({chrome,fetch:mockFetch,URL,TextDecoder,AbortController,Uint8Array,btoa,setTimeout,clearTimeout,console});
 w.importScripts=n=>vm.runInContext(source(n),w,{filename:n});
 vm.runInContext(source('worker.js'),w,{filename:'worker.js'});
 const send=(msg,sender)=>new Promise(resolve=>listeners[0](msg,sender,resolve));
 const own={url:'chrome-extension://fixture/popup.html'}, site={tab:{id:1},url:'https://music.yandex.ru/'};
 assert.equal((await send({type:'status'},own)).enabled,false);assert.equal(requests.length,0);
 assert.equal((await send({type:'audio',id:'42'},site)).ok,false);
 assert.equal((await send({type:'toggle',enabled:true},own)).count,35);
 assert.equal(requests.filter(x=>x.endsWith('list.json')).length,1);
 assert.equal((await send({type:'audio',id:'42'},{tab:{id:3},url:'https://other.invalid/'})).ok,false);
 let nextBlob=0,blobCount=0; const revoked=[];
 class TestURL extends URL {static createObjectURL(blob){assert.equal(blob.type,'audio/mpeg');blobCount++;return 'blob:fixture-'+(++nextBlob)}static revokeObjectURL(url){revoked.push(url)}}
 const timers=new Set();
 const timer=(fn,ms)=>{const t=setTimeout(fn,ms);timers.add(t);return t};
 const clear=t=>{clearTimeout(t);timers.delete(t)};
 const page=vm.createContext({chrome:{...chrome,runtime:{...chrome.runtime,sendMessage:msg=>send(msg,site)}},URL:TestURL,Blob,Uint8Array,atob,console,location:{origin:'https://music.yandex.ru'},setTimeout:timer,clearTimeout:clear,setInterval:()=>0});
 try{
 vm.runInContext(`
 globalThis.window=globalThis;
 const eventHandlers=[];
 globalThis.addEventListener=(type,fn)=>{if(type==='message')eventHandlers.push(fn)};
 globalThis.postMessage=(data,origin)=>{for(const fn of eventHandlers)fn({data,origin,source:window})};
 class Resource {async getFileInfo({trackId}){if(trackId==='50')throw Error('native unavailable');return {responseTime:12,fileInfo:{trackId,transport:'encraw',codec:'aac',urls:['https://native.invalid/'+trackId],key:'native_key'}}}
 async getFileInfoBatch({trackIds}){return {fileInfos:trackIds.map(trackId=>({trackId,codec:'aac',urls:['https://native.invalid/'+trackId]})),flag:true}}}
 const req=()=>({Resource});req.m={1:function(){return 'get-file-info'}};
 const queue=[];queue.push=function(item){item[2](req);return 1};globalThis.webpackChunk_N_E=queue;globalThis.resource=new Resource();
 `,page);
 for(const n of ['bridge.js','core.js','player.js'])vm.runInContext(source(n),page,{filename:n});
 const getStatus=()=>vm.runInContext('window.__fkBrowserStatus()',page);
 await waitFor(()=>getStatus().hooked===1);
 const result=await vm.runInContext("resource.getFileInfo({trackId:'42'})",page);
 assert.equal(result.fileInfo.transport,'raw');assert.equal(result.fileInfo.key,undefined);assert.equal(result.responseTime,12);assert.equal(blobCount,1);
 const cached=await vm.runInContext("resource.getFileInfo({trackId:'42'})",page);
 assert.equal(cached.fileInfo.url,result.fileInfo.url);assert.equal(requests.filter(x=>x.endsWith('/42')).length,1);
 const bad=await vm.runInContext("resource.getFileInfo({trackId:'43'})",page);assert.equal(bad.fileInfo.transport,'encraw');
 const unknown=await vm.runInContext("resource.getFileInfo({trackId:'99'})",page);assert.equal(unknown.fileInfo.transport,'encraw');assert.ok(!requests.some(x=>x.endsWith('/99')));
 await assert.rejects(vm.runInContext("resource.getFileInfo({trackId:'50'})",page),/native unavailable/);
 const batch=await vm.runInContext("resource.getFileInfoBatch({trackIds:['42','99','43']})",page);assert.equal(batch.fileInfos[0].transport,'raw');assert.equal(batch.fileInfos[1].codec,'aac');assert.equal(batch.fileInfos[2].codec,'aac');assert.equal(batch.flag,true);
 await send({type:'toggle',enabled:false},own);
 await waitFor(()=>!getStatus().enabled);
 const disabled=await vm.runInContext("resource.getFileInfo({trackId:'42'})",page);assert.equal(disabled.fileInfo.transport,'encraw');assert.equal(revoked.length,1);
 }finally{for(const t of timers)clearTimeout(t)}
});
