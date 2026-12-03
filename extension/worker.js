'use strict';
importScripts('core.js');
importScripts('supplemental.js');
importScripts('capture-worker.js');
const C=FKBrowserCore;
const EXTRAS=C.supplementalCatalog(FKSupplementalCatalog);
const LEGACY='https://raw.githubusercontent.com/Hazzz895/FckCensorData/refs/heads/main/';
const V2='https://raw.githubusercontent.com/fcensor-data/FkCensorData/refs/heads/main/';
const TTL=6*60*60*1000, PARTIAL_TTL=5*60*1000, MAX_AUDIO=24*1024*1024, MAX_CATALOG=2*1024*1024;
const SITE=/^https:\/\/music\.yandex\.(ru|com|kz|by|uz)\//;
let cache=null, task=null, attempted=0, inflight=new Map();
async function settings(){const v=await chrome.storage.local.get(['enabled']);return {enabled:v.enabled===true}}
async function bounded(url, limit, timeout, cacheMode='default') {
  const valid=C.allowedUrl(url);if(!valid)throw Error('Источник не разрешён');
  const ctrl=new AbortController(), timer=setTimeout(()=>ctrl.abort(),timeout);
  try{
    const res=await fetch(valid,{signal:ctrl.signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:cacheMode});
    if(!res.ok||C.allowedUrl(res.url)!==valid||!res.body)throw Error('Источник недоступен');
    if(Number(res.headers.get('content-length'))>limit)throw Error('Файл слишком большой');
    const reader=res.body.getReader(), chunks=[];let total=0;
    try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>limit){await reader.cancel();throw Error('Файл слишком большой')}chunks.push(value)}}
    finally{reader.releaseLock()}
    const bytes=new Uint8Array(total);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length}return bytes;
  }finally{clearTimeout(timer)}
}
async function text(url){return new TextDecoder().decode(await bounded(url,MAX_CATALOG,8000,'no-cache'))}
async function source(url,parse){const entries=parse(JSON.parse(await text(url)));if(!entries.size)throw Error('Пустой или неверный список');return entries}
async function names(url){const map=C.markdownNames(await text(url));if(!map.size)throw Error('Нет названий');return map}
function previousSource(v2){return new Map([...(cache?.entries||[])].filter(([,v])=>v2?v.url.startsWith('https://raw.githubusercontent.com/fcensor-data/'):v.url.startsWith('https://raw.githubusercontent.com/Hazzz895/')))}
async function load(force=false){
  if(task)return task;
  task=(async()=>{
    if(!cache){
      const saved=(await chrome.storage.local.get('catalog')).catalog;
      if(saved?.entries&&typeof saved.updated==='number'){
        // Refresh old cache formats to include newly supported catalog shards; retain fallback records.
        const entries=C.mergeCatalog(new Map(Object.entries(saved.entries)),new Map(),new Map(),EXTRAS);
        cache={entries,updated:saved.version===4?saved.updated:0,error:saved.error||'',partial:saved.partial===true};
      }
    }
    if(!force&&cache&&Date.now()-cache.updated<(cache.partial?PARTIAL_TTL:TTL))return cache;
    if(!force&&Date.now()-attempted<60_000)return cache||{entries:new Map(EXTRAS),updated:0,error:'Повторная попытка через минуту'};
    attempted=Date.now();
    const [old,extended,oldNames,newNames]=await Promise.allSettled([
      source(LEGACY+'list.json',C.catalog),
      source(V2+'list_v2.json',C.v2Catalog),
      names(LEGACY+'README.md'),
      names(V2+'README.md')
    ]);
    if(old.status==='rejected'&&extended.status==='rejected'){
      cache={entries:cache?.entries||new Map(EXTRAS),updated:cache?.updated||0,error:'Не удалось загрузить каталоги; используется сохранённая база',partial:true};
      return cache;
    }
    // Preserve records from temporarily unavailable sources; do not retain deleted records from a successful refresh.
    const legacy=old.status==='fulfilled'?old.value:previousSource(false);
    const v2=extended.status==='fulfilled'?extended.value:previousSource(true);
    const allNames=new Map();
    for(const [id,r] of cache?.entries||[])if(r.title)allNames.set(id,{title:r.title,artists:r.artists});
    if(oldNames.status==='fulfilled')for(const [id,r] of oldNames.value)allNames.set(id,r);
    if(newNames.status==='fulfilled')for(const [id,r] of newNames.value)allNames.set(id,r);
    const entries=C.mergeCatalog(legacy,v2,allNames,EXTRAS);
    const partial=[old,extended,oldNames,newNames].some(x=>x.status==='rejected');
    cache={entries,updated:Date.now(),error:partial?'Некоторые источники недоступны; база загружена частично':'',partial};
    try{await chrome.storage.local.set({catalog:{version:4,entries:Object.fromEntries(entries),updated:cache.updated,error:cache.error,partial}})}catch{}
    return cache;
  })().finally(()=>task=null);return task;
}
function encode(data){let str='';for(let i=0;i<data.length;i+=0x8000)str+=String.fromCharCode(...data.subarray(i,i+0x8000));return btoa(str)}
async function audio(key){
  if(!(await settings()).enabled)return {ok:false,error:'Выключено'};
  const cat=await load();const url=cat.entries.get(key)?.url;if(!url||!C.audioUrl(url))return {ok:false,error:'Нет в базе'};
  if(!(await settings()).enabled)return {ok:false,error:'Выключено'};
  if(inflight.has(key))return inflight.get(key);
  if(inflight.size>=2)return {ok:false,error:'Источник занят'};
  const work=(async()=>{
    try{const b=await bounded(url,MAX_AUDIO,6500);if(!C.audioType(b)||b.length<128)throw Error('Не MP3');if(!(await settings()).enabled)return {ok:false,error:'Выключено'};return {ok:true,base64:encode(b),mime:'audio/mpeg'}}
    catch(e){return {ok:false,error:String(e.message||e)}}
  })().finally(()=>inflight.delete(key));inflight.set(key,work);return work;
}
async function summary(force=false){
  let cfg=await settings();const cat=cfg.enabled?await load(force):cache;cfg=await settings();
  const records=cat?[...cat.entries.values()]:[];
  const syntheticIds=records.filter(r=>r.synthetic).map(r=>r.id);
  return {ok:true,enabled:cfg.enabled,count:records.length,named:records.filter(r=>r.title).length,restored:syntheticIds.length,updated:cat?.updated||0,error:cat?.error||'',ids:cfg.enabled?records.map(r=>r.id):[],syntheticIds:cfg.enabled?syntheticIds:[]};
}
async function search(query){
  if(typeof query!=='string'||query.length>320)return {ok:false,results:[],total:0,error:'Некорректный запрос'};
  if(!(await settings()).enabled)return {ok:true,enabled:false,results:[],total:0};
  const cat=await load();if(!(await settings()).enabled)return {ok:true,enabled:false,results:[],total:0};
  const matches=C.searchIndex([...cat.entries.values()],query);
  return {ok:true,enabled:true,total:matches.length,results:matches.slice(0,40).map(({id,title,artists,synthetic,durationMs})=>({id,title,artists,synthetic,durationMs}))};
}
async function route(msg,sender){
  const site=!!sender?.tab&&SITE.test(sender?.url||'');
  const own=sender?.url?.startsWith(chrome.runtime.getURL(''));
  if(!msg||typeof msg.type!=='string')return {ok:false};
  if(msg.type==='catalog'&&site)return summary();
  if(msg.type==='audio'&&site){const key=C.id(msg.id);return key?audio(key):{ok:false,error:'Некорректный ID'}}
  if(msg.type==='search'&&site)return search(msg.query);
  if(own&&msg.type==='status')return summary();
  if(own&&msg.type==='refresh')return summary(true);
  if(own&&msg.type==='toggle'){await chrome.storage.local.set({enabled:msg.enabled===true});return summary()}
  return {ok:false,error:'Недопустимый запрос'};
}
chrome.runtime.onMessage.addListener((msg,sender,send)=>{if(FKStageCapture.owns(msg))return FKStageCapture.handle(msg,sender,send);route(msg,sender).then(send,e=>send({ok:false,error:String(e.message||e)}));return true});
