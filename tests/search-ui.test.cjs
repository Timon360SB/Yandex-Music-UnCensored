const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const script=fs.readFileSync(path.join(__dirname,'../extension/search.js'),'utf8');
class Target{
  constructor(){this.listeners={}}
  addEventListener(type,fn){(this.listeners[type]??=[]).push(fn)}
  fire(type,args={}){for(const fn of this.listeners[type]??[])fn({target:this,preventDefault(){},...args})}
}
class Elem extends Target{
  constructor(tag='div'){super();this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.attributes={};this.hidden=false;this.isConnected=true;this.value='';this.textContent='';this.className='';this.style={setProperty(){},removeProperty(){}};this.classList={toggle:(name,on)=>on?this.classList.add(name):this.classList.remove(name),add:name=>{this.className=[...new Set((this.className+' '+name).trim().split(/\s+/))].join(' ')},remove:name=>{this.className=this.className.split(/\s+/).filter(v=>v!==name).join(' ')}}}
  append(...nodes){this.children.push(...nodes)}
  replaceChildren(...nodes){this.children=nodes}
  get childElementCount(){return this.children.length}
  setAttribute(name,val){this.attributes[name]=String(val)}
  getAttribute(name){return this.attributes[name]??null}
  removeAttribute(name){delete this.attributes[name];if(name==='src')this.src=''}
  attachShadow(){return this.shadow=new Elem('shadow-root')}
  focus(){}
}
class Input extends Elem{constructor(){super('input');this.type='text'}}
class Audio extends Elem{constructor(){super('audio');this.paused=true;this.src='';this.duration=120;this.currentTime=0;this.volume=1;this.muted=false;this.ended=false;this.rejectPlay=false}
  pause(){this.paused=true;this.fire('pause')}
  load(){}
  async play(){if(this.rejectPlay)throw Error('NotAllowedError');this.paused=false;this.ended=false;this.fire('playing')}
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function classOf(node,className){if(node.className?.split(/\s+/).includes(className))return node;for(const child of node.children??[]){const result=classOf(child,className);if(result)return result}return null}
function all(node,pred,res=[]){if(pred(node))res.push(node);for(const child of node.children??[])all(child,pred,res);return res}
function deferred(){let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}}
function fixture(url='https://music.yandex.ru/search?text=Старая%20песня',handler,enabled=true){
  const logs=[],posts=[],revoked=[],storageListeners=[],runtimeListeners=[];
  let blobCounter=0;
  const doc=new Target();doc.documentElement=new Elem('html');doc.createElement=tag=>tag==='input'?new Input():tag==='audio'?new Audio():new Elem(tag);
  const win=new Target();const location=new URL(url);win.postMessage=(msg,origin)=>posts.push({msg,origin});
  class URLMock extends URL{static createObjectURL(){return 'blob:fixture-'+(++blobCounter)}static revokeObjectURL(s){revoked.push(s)}}
  const chrome={storage:{local:{get:async()=>({enabled})},onChanged:{addListener:fn=>storageListeners.push(fn)}},runtime:{sendMessage:msg=>{logs.push(msg);return handler(msg)},onMessage:{addListener:fn=>runtimeListeners.push(fn)}}};
  const context=vm.createContext({document:doc,window:win,location,URL:URLMock,Blob,Uint8Array,atob,HTMLInputElement:Input,chrome,setTimeout,clearTimeout,setInterval:()=>0});
  vm.runInContext(script,context,{filename:'search.js'});
  const host=doc.documentElement.children[0],root=host.shadow;
  return {doc,win,location,host,root,logs,posts,revoked,storageListeners,runtimeListeners,el:name=>classOf(root,name),setEnabled:value=>storageListeners.forEach(fn=>fn({enabled:{newValue:value}},'local'))}
}
const result=(id='600000001000001',title='Старая песня')=>({ok:true,total:1,results:[{id,title,artists:'Автор',synthetic:true,durationMs:60000}]});
const audio={ok:true,base64:'SUQzBAAAAAAA',mime:'audio/mpeg'};
test('native query opens restored panel and plays only after local audio starts',async()=>{
  const f=fixture(undefined,async msg=>msg.type==='search'?result():audio);
  await wait(300);
  assert.equal(f.logs[0].query,'Старая песня');
  assert.equal(f.el('panel').hidden,false);
  assert.equal(f.el('track-name').textContent,'Старая песня');
  assert.match(f.el('tag').textContent,/ВОССТАНОВЛЕН/);
  assert.equal(f.posts.length,0);
  f.el('play').fire('click');
  await wait(0);
  assert.equal(f.logs.at(-1).type,'audio');assert.equal(f.el('audio').paused,false);
  assert.equal(f.posts.at(-1).msg.type,'pause-native');
  f.win.fire('message',{source:f.win,origin:f.location.origin,data:{channel:'fk-browser-v1',side:'page',type:'native-started'}});
  assert.equal(f.el('audio').paused,true);
  f.setEnabled(false);
  assert.equal(f.host.hidden,true);assert.equal(f.el('audio').hidden,true);assert.deepEqual(f.revoked,['blob:fixture-1']);
});
test('manual open permits empty search, and explicit dismissal suppresses future auto expansion',async()=>{
  const f=fixture('https://music.yandex.ru/home',async()=>result());
  await wait(0);assert.equal(f.el('panel').hidden,true);
  let response;f.runtimeListeners[0]({kind:'open-restored'},{},v=>response=v);
  await wait(0);assert.equal(response.ok,true);assert.equal(f.logs.at(-1).query,'');
  f.el('close').fire('click');assert.equal(f.el('panel').hidden,true);
  const input=new Input();input.setAttribute('placeholder','Поиск');input.value='новая';
  f.doc.fire('input',{target:input});await wait(300);
  assert.equal(f.logs.at(-1).query,'новая');assert.equal(f.el('panel').hidden,true);
});
test('stale audio is discarded when toggled off before fetch resolves',async()=>{
  const pending=deferred();
  const f=fixture('https://music.yandex.ru/album/1/track/42',msg=>msg.type==='search'?Promise.resolve(result('42')):pending.promise);
  await wait(0);f.el('launcher').fire('click');await wait(0);
  assert.equal(f.logs.at(-1).query,'42');f.el('play').fire('click');f.setEnabled(false);
  pending.resolve(audio);await wait(0);
  assert.equal(f.el('audio').hidden,true);assert.equal(f.posts.length,0);assert.equal(f.revoked.length,0);
});
test('new native search invalidates old outstanding results immediately',async()=>{
  const old=deferred(),fresh=deferred();
  const f=fixture('https://music.yandex.ru/search?text=old',msg=>msg.query==='old'?old.promise:fresh.promise);
  await wait(300);const input=new Input();input.setAttribute('placeholder','Поиск');input.value='new';f.doc.fire('input',{target:input});
  old.resolve(result('42','Старая'));
  await wait(0);assert.equal(f.el('panel').hidden,true);
  await wait(300);fresh.resolve(result('43','Новая'));
  await wait(0);assert.equal(f.el('panel').hidden,false);assert.equal(f.el('track-name').textContent,'Новая');
});

test('premium mini-player safely syncs play, seek, volume and native fallback',async()=>{
  const f=fixture(undefined,async msg=>msg.type==='search'?result():audio);
  await wait(300);f.el('play').fire('click');await wait(0);
  assert.equal(f.el('player-controls').hidden,false);
  assert.equal(f.el('main-play').getAttribute('aria-label'),'Пауза');
  assert.equal(f.el('main-play').dataset.glyph,'pause');
  assert.equal(f.el('audio').hidden,true);
  f.el('seek').value='500';f.el('seek').fire('input');
  assert.equal(f.el('audio').currentTime,60);
  assert.equal(f.el('time-current').textContent,'1:00');
  assert.equal(f.el('time-total').textContent,'2:00');
  f.el('volume').value='42';f.el('volume').fire('input');
  assert.equal(f.el('audio').volume,.42);
  f.el('mute').fire('click');assert.equal(f.el('audio').muted,true);
  f.el('mute').fire('click');assert.equal(f.el('audio').muted,false);
  f.el('main-play').fire('click');assert.equal(f.el('audio').paused,true);
  assert.equal(f.el('main-play').getAttribute('aria-label'),'Воспроизвести');
  f.el('main-play').fire('click');await wait(0);assert.equal(f.el('audio').paused,false);
  f.el('native-toggle').fire('click');assert.equal(f.el('audio').hidden,false);
  f.el('native-toggle').fire('click');assert.equal(f.el('audio').hidden,true);
  f.el('panel').fire('keydown',{key:'Escape'});assert.equal(f.el('panel').hidden,true);
  f.setEnabled(false);assert.equal(f.el('player-controls').hidden,true);assert.equal(f.el('audio').hidden,true);
});
test('blocked autoplay reveals native controls without pausing Yandex and invalid seek is ignored',async()=>{
  const f=fixture(undefined,async msg=>msg.type==='search'?result():audio);
  await wait(300);f.el('audio').rejectPlay=true;f.el('play').fire('click');await wait(0);
  assert.equal(f.posts.length,0);assert.equal(f.el('audio').hidden,false);assert.equal(f.el('native-toggle').getAttribute('aria-pressed'),'true');
  f.el('audio').duration=NaN;f.el('audio').fire('durationchange');
  assert.equal(f.el('seek').disabled,true);f.el('seek').value='900';f.el('seek').fire('input');assert.equal(f.el('audio').currentTime,0);
});
