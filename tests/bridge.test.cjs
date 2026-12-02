const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
test('disabling during in-flight catalog refresh immediately clears page catalog; stale response cannot re-enable',async()=>{
 const promises=[], posts=[], changes=[];
 const chrome={runtime:{sendMessage:msg=>new Promise(resolve=>promises.push({msg,resolve}))},storage:{onChanged:{addListener:fn=>changes.push(fn)}}};
 const w=vm.createContext({chrome,location:{origin:'https://music.yandex.ru'},setInterval:()=>0,emit:d=>posts.push(d)});
 vm.runInContext('window=globalThis;window.addEventListener=()=>{};window.postMessage=d=>emit(d)',w);
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../extension/bridge.js'),'utf8'),w);
 assert.equal(promises.length,1);
 changes[0]({enabled:{oldValue:true,newValue:false}},'local');
 assert.equal(posts.at(-1).enabled,false);
 promises[0].resolve({ok:true,enabled:true,ids:['42']});
 await new Promise(r=>setImmediate(r));
 assert.equal(promises.length,2);
 assert.ok(!posts.some(p=>p.enabled===true));
 promises[1].resolve({ok:true,enabled:false,ids:[]});
 await new Promise(r=>setImmediate(r));
 assert.equal(posts.at(-1).enabled,false);
});
