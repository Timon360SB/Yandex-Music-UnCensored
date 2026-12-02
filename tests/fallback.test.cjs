const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=name=>fs.readFileSync(path.join(__dirname,'../extension',name),'utf8');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function waitFor(fn,timeout=4000){const end=Date.now()+timeout;while(Date.now()<end){if(fn())return;await sleep(20)}throw Error('timed out')}
const valid=Buffer.concat([Buffer.from('ID3'),Buffer.alloc(500)]).toString('base64');
function fixture({defer=false}={}){
 let nextBlob=0;
 const timers=new Set(), requests=[], revoked=[];
 class U extends URL{static createObjectURL(){return 'blob:https://music.yandex.ru/'+(++nextBlob)}static revokeObjectURL(v){revoked.push(v)}}
 const origin='https://music.yandex.ru';
 const timeout=(fn,ms)=>{const t=setTimeout(()=>{timers.delete(t);fn()},ms);timers.add(t);return t};
 const clear=t=>{clearTimeout(t);timers.delete(t)};
 const p=vm.createContext({URL:U,Blob,Uint8Array,atob,console,location:{origin,href:origin+'/'},setTimeout:timeout,clearTimeout:clear});
 vm.runInContext(`
 globalThis.window=globalThis;
 const listeners={};
 globalThis.addEventListener=(type,fn)=>{(listeners[type]??=[]).push(fn)};
 globalThis.postMessage=(data,origin)=>{for(const fn of (listeners.message||[]))fn({data,origin,source:window})};
 class FakeMedia {
  constructor(){this.tagName='AUDIO';this.dataset={};this.paused=true;this.ended=false;this.readyState=4;this.duration=240;this.currentTime=20;this.volume=.7;this.muted=false;this.playbackRate=1;this.loop=false;this.src='';this.listeners={};this.playCount=0}
  addEventListener(type,fn){(this.listeners[type]??=[]).push(fn)}
  emit(type){for(const fn of(this.listeners[type]||[]))fn({type,target:this})}
  play(){this.paused=false;this.playCount++;this.emit('playing');return Promise.resolve()}
  pause(){this.paused=true;this.emit('pause')}
  removeAttribute(name){if(name==='src')this.src=''}
  load(){}
  get currentSrc(){return this.src}
 }
 globalThis.HTMLMediaElement=FakeMedia;
 globalThis.created=[];
 globalThis.native=new FakeMedia();native.src='https://native.invalid/42';
 globalThis.overlay=new FakeMedia();overlay.dataset.fkRestored='true';overlay.src='blob:restored';
 globalThis.trackLinks=[{href:'https://music.yandex.ru/album/10/track/42',textContent:'Песня',getAttribute(){return null}}];
 globalThis.bar={isConnected:true,hidden:false,getAttribute(){return null},querySelectorAll(){return trackLinks}};
 globalThis.navigator={mediaSession:{metadata:{title:'Песня'}}};
 globalThis.document={
   createElement(){const m=new FakeMedia();created.push(m);return m},
   querySelectorAll(selector){return selector==='audio'?[]:[bar]},
   addEventListener(){},
 };
 `,p);
 const evaluate=js=>vm.runInContext(js,p);
 p._onRequest=m=>{requests.push(m);if(!defer)reply(m)};
 evaluate(`window.addEventListener('message',e=>{if(e.data.side==='page'&&e.data.type==='audio')_onRequest(e.data)})`);
 function reply(m){p._reply={channel:'fk-browser-v1',side:'extension',type:'audio',token:m.token,ok:true,base64:valid,mime:'audio/mpeg'};evaluate('window.postMessage(_reply,location.origin)')}
 function catalog(enabled=true,ids=['42']){p._catalog={channel:'fk-browser-v1',side:'extension',type:'catalog',enabled,ids};evaluate('window.postMessage(_catalog,location.origin)')}
 function setTrack(id,title='Песня'){p._id=id;p._title=title;evaluate(`trackLinks=[{href:location.origin+'/track/'+_id,textContent:_title,getAttribute(){return null}}];navigator.mediaSession.metadata.title=_title`)}
 for(const file of ['core.js','player.js'])vm.runInContext(read(file),p,{filename:file});
 catalog();
 return {evaluate,requests,revoked,reply,catalog,setTrack,close(){for(const t of timers)clearTimeout(t);timers.clear()}};
}
test('fallback substitutes exact detached native audio only after replacement starts and mirrors playback',async()=>{
 const f=fixture({defer:true});
 try{
  await f.evaluate('native.play()');await waitFor(()=>f.requests.length===1);
  assert.equal(f.evaluate('native.muted'),false,'must leave original audible while fetching');
  f.reply(f.requests[0]);await waitFor(()=>f.evaluate('native.muted'));
  assert.equal(f.evaluate('created.length'),1);assert.equal(f.evaluate('created[0].paused'),false);assert.equal(f.evaluate('created[0].currentTime'),20);
  f.evaluate('native.currentTime=44; native.volume=.25; native.playbackRate=1.5');
  await waitFor(()=>f.evaluate('created[0].currentTime===44&&created[0].volume===.25&&created[0].playbackRate===1.5'));
  f.evaluate('native.pause()');await waitFor(()=>f.evaluate('created[0].paused'));
  await f.evaluate('native.play()');await waitFor(()=>f.evaluate('!created[0].paused'));
  f.setTrack('99','Другая');await waitFor(()=>f.evaluate('!native.muted&&created[0].paused'));
  assert.equal(f.requests.length,1);
 }finally{f.close()}
});
test('late audio cannot mute a switched or disabled track; dubious player title never requests',async()=>{
 const f=fixture({defer:true});
 try{
  f.evaluate("navigator.mediaSession.metadata.title='Не совпадает'");await f.evaluate('native.play()');await sleep(900);assert.equal(f.requests.length,0);
  f.evaluate("navigator.mediaSession.metadata.title='Песня'");await waitFor(()=>f.requests.length===1);
  f.setTrack('99','Другая');f.reply(f.requests[0]);await sleep(500);
  assert.equal(f.evaluate('native.muted'),false);assert.equal(f.evaluate('created.length'),0);
  f.setTrack('42');await waitFor(()=>f.evaluate('native.muted'));
  f.catalog(false);await waitFor(()=>f.evaluate('!native.muted&&created[0].paused'));
 }finally{f.close()}
});
test('pause-native message never pauses restored audio and disabling preserves initially muted native audio',async()=>{
 const f=fixture();
 try{
  f.evaluate('native.muted=true');await f.evaluate('native.play()');await waitFor(()=>f.evaluate('created.length===1&&!created[0].paused'));
  assert.equal(f.evaluate('created[0].muted'),true);
  f.catalog(false);await waitFor(()=>f.evaluate('created[0].paused'));assert.equal(f.evaluate('native.muted'),true);
  f.catalog(true);await f.evaluate('overlay.play()');f.evaluate("window.postMessage({channel:'fk-browser-v1',side:'page',type:'pause-native'},location.origin)");
  await waitFor(()=>f.evaluate('native.paused'));assert.equal(f.evaluate('overlay.paused'),false);
 }finally{f.close()}
});
test('synthetic or ambiguous track IDs cannot substitute normal native media',async()=>{
 const f=fixture();
 try{
  f.catalog(true,['600000001000001','42']);f.setTrack('600000001000001');
  await f.evaluate('native.play()');await sleep(800);assert.equal(f.requests.length,0);
  f.setTrack('42');f.evaluate("trackLinks.push({href:location.origin+'/track/99',textContent:'Песня',getAttribute(){return null}})");
  await sleep(800);assert.equal(f.requests.length,0);assert.equal(f.evaluate('native.muted'),false)
 }finally{f.close()}
});
test('a successful native resource replacement is not played a second time',async()=>{
 const f=fixture();
 try{
  f.evaluate(`
    class R {async getFileInfo({trackId}){return {fileInfo:{trackId,urls:['https://native.invalid/'+trackId]}}}}
    globalThis.r=new R(); const req=()=>({R});req.m={1:function(){return 'get-file-info'}};
    const q=[];q.push=item=>{item[2](req);return 1};globalThis.webpackChunk_N_E=q;
  `);
  await waitFor(()=>f.evaluate('__fkBrowserStatus().hooked')===1);
  const a=await f.evaluate("r.getFileInfo({trackId:'42'})");
  assert.ok(a.fileInfo.url.startsWith('blob:'));
  f.evaluate("native.src="+JSON.stringify(a.fileInfo.url));await f.evaluate('native.play()');await sleep(1300);
  assert.equal(f.evaluate('native.muted'),false);assert.equal(f.evaluate('created.length'),0);assert.equal(f.requests.length,1);
 }finally{f.close()}
});
test('a fresh resource stays usable while four old resources are pinned by native media',async()=>{
 const f=fixture();
 try{
  f.catalog(true,['42','43','44','45','46']);f.setTrack('99','Не в базе');
  f.evaluate(`
    class R {async getFileInfo({trackId}){return {fileInfo:{trackId,urls:['https://native.invalid/'+trackId]}}}}
    globalThis.r=new R(); const req=()=>({R});req.m={1:function(){return 'get-file-info'}};
    const q=[];q.push=item=>{item[2](req);return 1};globalThis.webpackChunk_N_E=q;
  `);
  await waitFor(()=>f.evaluate('__fkBrowserStatus().hooked')===1);
  for(const id of ['42','43','44','45']){
   const res=await f.evaluate("r.getFileInfo({trackId:"+JSON.stringify(id)+"})");
   assert.ok(res.fileInfo.url.startsWith('blob:'));
   await f.evaluate(`(async()=>{const a=new HTMLMediaElement();a.src=${JSON.stringify(res.fileInfo.url)};await a.play();a.pause()})()`)
  }
  const fresh=(await f.evaluate("r.getFileInfo({trackId:'46'})")).fileInfo.url;
  assert.ok(fresh.startsWith('blob:'));await sleep(1300);
  assert.equal(f.revoked.includes(fresh),false,'fresh URL must survive later pruning tick')
 }finally{f.close()}
});
