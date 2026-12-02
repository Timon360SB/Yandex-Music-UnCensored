const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=path.join(__dirname,'../extension/stage-visual.js');
const script=fs.existsSync(source)?fs.readFileSync(source,'utf8'):'';
function fixture({width=600,height=600,dpr=3,reduced=false,context=true}={}){
 const log=[];let rect={width,height},clock=0;
 function record(name,...args){for(const x of args)if(typeof x==='number')assert.ok(Number.isFinite(x),`${name}: nonfinite coordinate`);log.push([name,...args]);}
 const ctx=new Proxy({}, {get(target,key){if(key in target)return target[key];if(key==='createRadialGradient'||key==='createLinearGradient')return (...args)=>{record(key,...args);return {addColorStop:(...values)=>record('colorStop',...values)}};return (...args)=>record(key,...args)},set(target,key,val){target[key]=val;record('style:'+String(key),typeof val==='object'?'gradient':val);return true}});
 const canvas={width:0,height:0,getContext:()=>context?ctx:null,getBoundingClientRect:()=>rect};
 const env=vm.createContext({devicePixelRatio:dpr,matchMedia:()=>({matches:reduced}),performance:{now:()=>clock},fetch:()=>{throw Error('renderer must not request network')},requestAnimationFrame:()=>{throw Error('renderer must not own a RAF loop')},setTimeout:()=>{throw Error('renderer must not create timers')}});
 vm.runInContext(script,env,{filename:'stage-visual.js'});
 assert.equal(typeof env.FKStageVisual?.create,'function','renderer exposes create contract');
 const renderer=env.FKStageVisual.create(canvas);
 return {canvas,renderer,log,resize(w,h){rect={width:w,height:h}},draw(params={}){clock+=17;log.length=0;renderer.render(params);return log.slice()}};
}
const wave={mode:'orbit',active:true,energy:.67,bins:Array.from({length:48},(_,i)=>(i%8)/7),accent:'#e9a1f0',intensity:70,particles:true};
test('canvas fits measured size with bounded DPR, and resizes with layout',()=>{
 const f=fixture({width:480,height:360,dpr:5});f.draw(wave);
 assert.ok(f.canvas.width>=480&&f.canvas.width<=960);assert.ok(f.canvas.height>=360&&f.canvas.height<=720);
 f.resize(320,240);f.draw(wave);assert.ok(f.canvas.width>=320&&f.canvas.width<=640);assert.ok(f.canvas.height>=240&&f.canvas.height<=480);
});
test('orbit draws frequency-dependent geometry; equal energy with different bins yields visibly different contour',()=>{
 const a=fixture().draw({...wave,bins:Array(48).fill(.1),particles:false});
 const b=fixture().draw({...wave,bins:Array.from({length:48},(_,i)=>i<16?.9:.1),particles:false});
 const geometry=log=>log.filter(([method])=>method==='quadraticCurveTo'||method==='lineTo');
 assert.ok(geometry(a).length>32);assert.notDeepEqual(geometry(a),geometry(b));
});
test('inactive frame immediately uses the same static visual irrespective of received spectrum or previous live frame',()=>{
 const f=fixture();f.draw(wave);
 const inactive=f.draw({...wave,active:false});
 const baseline=fixture().draw({...wave,active:false,bins:[],energy:0});
 assert.deepEqual(inactive,baseline);
});
test('cover, pulse and orbit are visually distinct, including static fallback',()=>{
 const outputs=['cover','pulse','orbit'].map(mode=>fixture().draw({...wave,mode,active:false,particles:false}));
 assert.notDeepEqual(outputs[0],outputs[1]);assert.notDeepEqual(outputs[1],outputs[2]);assert.notDeepEqual(outputs[0],outputs[2]);
});
test('reduced motion suppresses audio driven visual changes',()=>{
 const a=fixture({reduced:true});const active=a.draw(wave);const staticFrame=fixture({reduced:true}).draw({...wave,active:false,energy:0,bins:[]});
 assert.deepEqual(active,staticFrame);
});
test('malformed amplitude, oversized spectrum and unsafe colors do not produce invalid canvas coordinates or styles',()=>{
 const f=fixture();const log=f.draw({mode:'orbit',active:true,bins:[Infinity,-1,'bad',NaN,...Array(10000).fill(5)],energy:Infinity,intensity:NaN,accent:'url(https://evil.example/x)',particles:true});
 assert.ok(log.length>0&&log.length<2000);assert.ok(!JSON.stringify(log).includes('evil.example'));
 assert.doesNotThrow(()=>f.draw(null));
});
test('destroy clears drawing and stops subsequent rendering; unavailable canvas context is harmless',()=>{
 const f=fixture();f.draw(wave);f.log.length=0;f.renderer.destroy();assert.ok(f.log.some(([name])=>name==='clearRect'));
 assert.equal(f.draw(wave).length,0);assert.doesNotThrow(()=>f.renderer.destroy());const missing=fixture({context:false});assert.doesNotThrow(()=>missing.draw(wave));
});
test('silence produces static ring after a loud frame and the square frame reacts to measured energy',()=>{
 const f=fixture();f.draw(wave);
 assert.deepEqual(f.draw({...wave,energy:0,bins:Array(48).fill(0)}),fixture().draw({...wave,active:false,bins:[],energy:0}));
 const quiet=fixture().draw({...wave,mode:'pulse',energy:0,bins:[],particles:false});
 const loud=fixture().draw({...wave,mode:'pulse',energy:.9,particles:false});
 assert.notDeepEqual(quiet.filter(([k])=>k==='moveTo'),loud.filter(([k])=>k==='moveTo'));
});
test('non-array binary views cannot cause rendering to throw',()=>{
 const f=fixture();assert.doesNotThrow(()=>f.draw({...wave,bins:new DataView(new ArrayBuffer(16))}));
});

test('native edge waveform follows the compact cover radius using only supplied bins and never fills/duplicates art',()=>{const params={...wave,nativeEdge:true,particles:false};const a=fixture({width:300,height:300}).draw({...params,bins:Array(48).fill(.1)});const b=fixture({width:300,height:300}).draw({...params,bins:Array.from({length:48},(_,i)=>i<16?.9:.1)});const shape=log=>log.filter(([method])=>method==='quadraticCurveTo');assert.notDeepEqual(shape(a),shape(b));assert.ok(shape(a).every(row=>row.slice(1).every(n=>n>=0&&n<=300)));assert.ok(!a.some(([name])=>name==='fill'||name==='fillRect'||name==='drawImage'));const f=fixture({width:300,height:300});f.draw(params);assert.deepEqual(f.draw({...params,active:false}),fixture({width:300,height:300}).draw({...params,active:false,bins:[],energy:0}));});

test('optional native edge dust stays inside the original canvas and responds to real audio',()=>{for(const mode of ['pulse','orbit']){const f=fixture({width:300,height:300});const params={...wave,nativeEdge:true,mode};const dots=f.draw(params).filter(([name])=>name==='arc');const quiet=fixture({width:300,height:300}).draw({...params,active:false,bins:[],energy:0}).filter(([name])=>name==='arc');assert.ok(dots.length>=24);assert.notDeepEqual(dots,quiet);assert.ok(dots.every(([,x,y,r])=>x-r>=0&&y-r>=0&&x+r<=300&&y+r<=300));assert.ok(f.draw({...params,particles:false}).filter(([name])=>name==='arc').length<dots.length)}});
