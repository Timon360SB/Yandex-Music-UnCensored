const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=name=>fs.readFileSync(path.join(__dirname,'../extension',name),'utf8');

const OWN='https://raw.githubusercontent.com/Iakovyt/Yandex-Music-UnCensored-Data/refs/heads/main/';
const LEGACY='https://raw.githubusercontent.com/Hazzz895/FckCensorData/refs/heads/main/tracks/';
const V2='https://raw.githubusercontent.com/fcensor-data/FkCensorData_01/refs/heads/main/tracks/';
const ownSender={url:'chrome-extension://fixture/popup.html'},site={tab:{id:1},url:'https://music.yandex.ru/'};
const synthetic='600000001000001';
const index=()=>({
  project:'Yandex-Music-UnCensored-Data',schemaVersion:1,version:'0.2.0',
  counts:{local_synthetic:1,overlap:1,unique:3,unverified:3,yandex_candidates:2},
  sources:[{count:1,key:'legacy',repository:'https://github.com/Hazzz895/FckCensorData'},
    {count:3,key:'v2',repository:'https://github.com/fcensor-data/FkCensorData'}],
  tracks:[{id:'42',kind:'yandex_candidate',sources:['legacy','v2'],status:'pending_review'},
    {id:'9999',kind:'yandex_candidate',sources:['v2'],status:'pending_review'},
    {id:synthetic,kind:'local_synthetic',sources:['v2'],status:'pending_review'}]
});
const verified=(id='42')=>({id,title:'Собственная запись',artists:'Автор',durationMs:120000,
  status:'verified',url:OWN+'tracks/'+id+'.mp3',
  provenance:{basis:'artist_permission',evidenceUrl:'https://example.com/rights',verifiedAt:'2026-01-01'}});
const approved=(tracks=[])=>({count:tracks.length,schemaVersion:1,tracks,version:'0.2.0'});
const mp3=()=>{const b=new Uint8Array(512);b.set([73,68,51]);return b};
const legacy=()=>({tracks:{42:LEGACY+'42'}});
const v2=()=>({sources:[{tracks:{43:{title:'Резервная запись',artists:'Резерв'}},
  tracksStorages:[{urlTemplate:V2.slice(8)+'%%',trackIds:[43]}]}]});
const fixture=()=>({index:index(),catalog:approved([verified()]),legacy:legacy(),v2:v2(),
  ownAudio:mp3(),fallbackAudio:mp3(),names:'| | [Старая запись](https://music.yandex.ru/track/42) | [Исполнитель](https://music.yandex.ru/artist/1) |'});
function worker(state,saved={enabled:true},requests=[],timing=null){
  const listeners=[];
  const chrome={storage:{local:{get:async k=>Array.isArray(k)?Object.fromEntries(k.map(x=>[x,saved[x]])):{[k]:saved[k]},set:async o=>Object.assign(saved,o)}},
    runtime:{getURL:()=> 'chrome-extension://fixture/',onMessage:{addListener:fn=>listeners.push(fn)}}};
  const fetch=async (u,opts)=>{
    requests.push(String(u));let value;
    if(u===OWN+'index.json')value=state.index;
    else if(u===OWN+'catalog.json')value=state.catalog;
    else if(u.endsWith('/list.json'))value=state.legacy;
    else if(u.endsWith('/list_v2.json'))value=state.v2;
    else if(u.endsWith('/README.md'))value=state.names;
    else if(u.startsWith(OWN+'tracks/'))value=state.ownAudio;
    else if(u.startsWith(LEGACY)||u.startsWith(V2))value=state.fallbackAudio;
    else throw Error('unexpected network URL '+u);
    if(u.endsWith('.json')||u.endsWith('.md'))assert.equal(opts.cache,'no-cache');
    assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'error');
    if(value==='__wait_abort__')return new Promise((resolve,reject)=>opts.signal.addEventListener('abort',()=>{
      timing?.onAbort?.();reject(Error('timeout'));
    },{once:true}));
    if(value instanceof Error)throw value;
    if(value===undefined)throw Error('offline');
    const r=new Response(typeof value==='string'||value instanceof Uint8Array?value:JSON.stringify(value));
    Object.defineProperty(r,'url',{value:String(u)});return r;
  };
  class MockDate extends Date {static now(){return timing?.now??Date.now()}}
  const timer=timing?(fn,ms)=>{
    timing.budgets.push(ms);
    return setTimeout(()=>{timing.now+=ms;fn()},ms===8000?ms:0);
  }:setTimeout;
  const ctx=vm.createContext({chrome,fetch,URL,TextDecoder,AbortController,Uint8Array,btoa,Date:MockDate,setTimeout:timer,clearTimeout,console});
  ctx.importScripts=n=>vm.runInContext(source(n),ctx,{filename:n});
  vm.runInContext(source('worker.js'),ctx,{filename:'worker.js'});
  return {send:(msg,sender=ownSender)=>new Promise(resolve=>listeners[0](msg,sender,resolve)),saved,requests};
}
test('own-project data loads by exact URLs; approved records take priority; candidates stay out of playable catalog',async()=>{
  const state=fixture(),{send,requests,saved}=worker(state);
  const s=await send({type:'status'});
  assert.equal(s.ownState,'ready');assert.equal(s.ownVersion,'0.2.0');assert.equal(s.ownIndexCount,3);
  assert.equal(s.ownAudioCount,1);assert.equal(s.ownMatchedCount,1);assert.ok(s.ownUpdated>0);
  assert.equal(saved.catalog.version,5);
  assert.ok(requests.includes(OWN+'index.json'));assert.ok(requests.includes(OWN+'catalog.json'));
  assert.ok(s.ids.includes('42'));assert.ok(s.ids.includes('43'));
  assert.ok(!s.ids.includes('9999'));assert.ok(!s.ids.includes(synthetic));assert.equal(s.restored,0);
  assert.equal((await send({type:'search',query:'9999'},site)).total,0);
  assert.equal((await send({type:'audio',id:'9999'},site)).ok,false);
  assert.equal((await send({type:'search',query:'Собственная запись'},site)).results[0].id,'42');
  assert.equal((await send({type:'audio',id:'42'},site)).ok,true);
  assert.ok(requests.includes(OWN+'tracks/42.mp3'));
  assert.ok(!requests.includes(LEGACY+'42'));
  // An unavailable approved file must not discard the authenticated fallback.
  state.ownAudio=undefined;
  assert.equal((await send({type:'audio',id:'42'},site)).ok,true);
  assert.ok(requests.includes(LEGACY+'42'));
});
test('failed or malformed own data preserves last verified index/catalog across service worker restart',async()=>{
  const state=fixture(),first=worker(state);
  const initial=await first.send({type:'status'});
  state.index={schemaVersion:1,tracks:[]};state.catalog={count:1,tracks:[]};
  state.legacy=undefined;state.v2=undefined;state.names=undefined;
  const restarted=worker(state,first.saved);
  const s=await restarted.send({type:'refresh'});
  assert.equal(s.ownState,'cached');assert.equal(s.ownIndexCount,initial.ownIndexCount);
  assert.equal(s.ownAudioCount,1);assert.equal(s.ownUpdated,initial.ownUpdated);
  assert.ok(s.ids.includes('42'));assert.ok(s.ids.includes('43'));assert.ok(!s.ids.includes('9999'));
  assert.equal((await restarted.send({type:'audio',id:'42'},site)).ok,true);
  assert.ok(restarted.requests.includes(OWN+'tracks/42.mp3'));
  state.index=index();state.catalog=undefined;
  assert.equal((await restarted.send({type:'refresh'})).ownState,'partial');
});
test('valid empty own catalog removes old approved records, retains external fallback, and preserves index status',async()=>{
  const state=fixture();state.catalog=approved([verified(),verified('99')]);
  const {send,requests}=worker(state);
  const s=await send({type:'status'});
  assert.ok(s.ids.includes('99'));assert.equal(s.ownAudioCount,2);
  const before=requests.length;
  state.catalog=approved();state.legacy=undefined;state.v2=undefined;state.names=undefined;
  const next=await send({type:'refresh'});
  assert.equal(next.ownState,'ready');assert.equal(next.ownIndexCount,3);assert.equal(next.ownAudioCount,0);
  assert.ok(next.ids.includes('42'));assert.ok(!next.ids.includes('99'));
  assert.equal((await send({type:'audio',id:'42'},site)).ok,true);
  assert.equal((await send({type:'audio',id:'99'},site)).ok,false);
  assert.ok(requests.slice(before).includes(LEGACY+'42'));
});
test('own data unavailable initially: use legacy fallback without claiming own records',async()=>{
  const state=fixture();state.index=undefined;state.catalog=undefined;
  const {send}=worker(state);
  const s=await send({type:'status'});
  assert.equal(s.ownState,'unavailable');assert.equal(s.ownIndexCount,0);assert.equal(s.ownAudioCount,0);
  assert.ok(s.ids.includes('42'));assert.ok(s.ids.includes('43'));
  assert.equal((await send({type:'audio',id:'42'},site)).ok,true);
});
test('v4 cache is migrated even when fresh, and old-source own URLs cannot bypass verified catalog',async()=>{
  const state=fixture();state.catalog=approved();
  state.legacy.tracks['77']=OWN+'tracks/77.mp3';
  const {send,saved,requests}=worker(state,{enabled:true,catalog:{version:4,updated:Date.now(),entries:{42:LEGACY+'42'}}});
  const s=await send({type:'status'});
  assert.equal(saved.catalog.version,5);
  assert.ok(requests.includes(OWN+'index.json'));assert.equal(s.ownState,'ready');
  assert.ok(!s.ids.includes('77'));assert.equal((await send({type:'audio',id:'77'},site)).ok,false);
  assert.ok(!requests.includes(OWN+'tracks/77.mp3'));
});

test('own audio timeout still permits fallback under a shared 6500ms deadline',async()=>{
  const state=fixture(),timing={now:Date.now(),budgets:[]};state.ownAudio='__wait_abort__';
  const {send,requests}=worker(state,{enabled:true},[],timing);
  assert.equal((await send({type:'status'})).ownState,'ready');
  timing.budgets.length=0;
  assert.equal((await send({type:'audio',id:'42'},site)).ok,true);
  assert.ok(requests.includes(OWN+'tracks/42.mp3'));assert.ok(requests.includes(LEGACY+'42'));
  assert.deepEqual(timing.budgets,[3000,3500]);
  // One available source receives the full budget.
  timing.budgets.length=0;
  assert.equal((await send({type:'audio',id:'43'},site)).ok,true);
  assert.deepEqual(timing.budgets,[6500]);
});
test('disabling during own audio timeout prevents fallback requests',async()=>{
  const state=fixture(),saved={enabled:true},timing={now:Date.now(),budgets:[],onAbort:()=>saved.enabled=false};
  state.ownAudio='__wait_abort__';
  const {send,requests}=worker(state,saved,[],timing);
  await send({type:'status'});
  const response=await send({type:'audio',id:'42'},site);
  assert.equal(response.ok,false);assert.equal(response.error,'Выключено');assert.ok(!requests.includes(LEGACY+'42'));
});
