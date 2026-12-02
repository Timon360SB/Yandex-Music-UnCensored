const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const file=path.join(__dirname,'../extension/audio-router.js'),source=fs.existsSync(file)?fs.readFileSync(file,'utf8'):'';
const wait=()=>new Promise(r=>setImmediate(r));
const ext='chrome-extension://fixture/',sender={id:'fixture',url:ext+'worker.js'};
const frame={type:'stage-spectrum',active:true,bins:[-1,.5,2,NaN],energy:5};
class Target{constructor(){this.handlers={}}addEventListener(k,f){(this.handlers[k]??=[]).push(f)}fire(k){for(const f of this.handlers[k]??[])f()}}
function fixture({setting,reading,native=true,throws=false,snapshot=null}={}){
 const doc=new Target();doc.hidden=false;let fullscreen=false,cover=false,wave=false,theme=false,backdrop=false;const candidates=[];let route='/other';const marker=(selector)=>selector.includes('data-fc-fullscreen')&&fullscreen||selector.includes('data-fc-wave-shell')&&backdrop||selector.includes('data-fc-wave=')&&wave;const visibleMarker={className:'VibePage_root__abc',tagName:'DIV',getClientRects:()=>[{}],getBoundingClientRect:()=>({width:1200,height:800}),styleData:{backgroundImage:'none',opacity:'1'}};doc.querySelector=selector=>marker(selector)?visibleMarker:null;doc.querySelectorAll=selector=>marker(selector)?[visibleMarker]:selector.includes('data-fc-')?[]:candidates;doc.documentElement={className:'ym-dark-theme account-private123',tagName:'HTML',getAttribute:name=>name==='data-fc-has-cover'&&cover||name==='data-fc-theme'&&theme?'on':null,getClientRects:()=>[{}],getBoundingClientRect:()=>({width:1280,height:900}),styleData:{backgroundImage:'none',backgroundColor:'rgb(0,0,0)',opacity:'1'}};const win=new Target();const listeners=[],changes=[],frames=[],messages=[];let active=native,broken=throws;
 const chrome={runtime:{id:'fixture',getURL:p=>ext+(p||''),onMessage:{addListener:fn=>listeners.push(fn)},sendMessage:msg=>{messages.push(msg);return Promise.resolve({ok:true})}},storage:{local:{get:()=>reading||Promise.resolve(setting===undefined?{}:{themeEnabled:setting})},onChanged:{addListener:fn=>changes.push(fn)}}};
 const nativeApi={active:()=>active,onFrame:msg=>{if(broken)throw Error('failed');frames.push(msg)}};
 const context=vm.createContext({document:doc,window:win,chrome,URL,location:{origin:'https://music.yandex.ru',get pathname(){return route}},FKThemeState:{getCurrentTrack:()=>snapshot},innerWidth:1280,innerHeight:900,getComputedStyle:(el,pseudo)=>pseudo?(el.pseudos?.[pseudo]||{backgroundImage:"none",backgroundColor:"rgba(0, 0, 0, 0)",opacity:"1"}):el.styleData||{backgroundImage:"none",backgroundColor:"rgba(0, 0, 0, 0)",opacity:"1"},FKNativeAtmosphere:nativeApi});vm.runInContext(source,context);
 function send(msg,s=sender){let result;for(const listener of listeners)listener(msg,s,r=>{result=r});return result}
 return {doc,win,frames,messages,send,candidates,setRoute:v=>{route=v},setShellBackground:v=>{visibleMarker.styleData.backgroundImage=v},setStatus:(f,c,w=false,t=true,b=false)=>{fullscreen=f;cover=c;wave=w;theme=t;backdrop=b;visibleMarker.styleData.backgroundImage=b?'linear-gradient(red, black)':'none'},set:v=>changes.forEach(fn=>fn({themeEnabled:{newValue:v}},'local')),setNative:v=>{active=v},broken:v=>{broken=v},hide:()=>{doc.hidden=true;doc.fire('visibilitychange')},show:()=>{doc.hidden=false;doc.fire('visibilitychange')}};
}
test('native-only router authenticates worker and bounds spectrum data without opening any stage',async()=>{
 const f=fixture();await wait();assert.equal(f.send({type:'stage-open'}),undefined);assert.equal(f.send(frame,{id:'other'}),undefined);assert.equal(f.send(frame,{id:'fixture',tab:{id:7}}),undefined);assert.equal(f.send(frame,{id:'fixture',url:ext+'popup.html'}),undefined);assert.equal(f.frames.length,0);
 assert.equal(f.send(frame).ok,true);assert.equal(f.frames.length,1);assert.deepEqual(Array.from(f.frames[0].bins),[0,.5,1,0]);assert.equal(f.frames[0].energy,1);assert.equal(f.send({...frame,bins:Array(100).fill(.25)},{id:'fixture'}).ok,true);assert.equal(f.frames.at(-1).bins.length,48);
 assert.equal(f.send({type:'stage-spectrum',active:false,bins:[],energy:1}).ok,true);assert.equal(f.frames.at(-1).active,false);assert.equal(f.frames.at(-1).energy,0);
});
test('disabled, malformed or hidden atmosphere fails closed and clears existing capture',async()=>{
 for(const setting of [false,'true',null]){const f=fixture({setting});await wait();assert.equal(f.send(frame).ok,false);assert.equal(f.frames.length,0)}
 const f=fixture({setting:true});await wait();assert.equal(f.send(frame).ok,true);f.hide();assert.equal(f.messages.at(-1).type,'stage-capture-stop');assert.equal(f.frames.at(-1).active,false);assert.equal(f.send(frame).ok,false);
 f.show();assert.equal(f.send(frame).ok,true);f.set(false);assert.equal(f.messages.at(-1).type,'stage-capture-stop');assert.equal(f.frames.at(-1).active,false);assert.equal(f.send(frame).ok,false);
 f.set(undefined);assert.equal(f.send(frame).ok,true);f.win.fire('pagehide');assert.equal(f.messages.at(-1).type,'stage-capture-stop');assert.equal(f.send(frame).ok,false);
});
test('missing/inactive native or malformed active frame does not acknowledge capture',async()=>{
 const f=fixture({native:false});await wait();assert.equal(f.send(frame).ok,false);f.setNative(true);assert.equal(f.send({...frame,bins:'invalid'}).ok,false);assert.equal(f.send({...frame,bins:[]}).ok,false);assert.equal(f.send({...frame,active:'true'}).ok,false);f.broken(true);assert.equal(f.send(frame).ok,false);
});
test('late startup storage read cannot enable a newer explicit disable; rejected storage defaults fail closed',async()=>{
 let resolve;const read=new Promise(r=>resolve=r),f=fixture({reading:read});assert.equal(f.send(frame).ok,false);f.set(false);resolve({themeEnabled:true});await wait();assert.equal(f.send(frame).ok,false);f.set(true);assert.equal(f.send(frame).ok,true);
 const g=fixture({reading:Promise.reject(Error('storage inaccessible'))});await wait();assert.equal(g.send(frame).ok,false);
});

test('popup can inspect native theme detection with no track details or DOM changes',async()=>{
 const f=fixture(),popup={id:'fixture',url:ext+'popup.html'};
 await wait();assert.equal(f.send({type:'native-theme-status'},popup).fullscreen,false);
 f.setStatus(true,false);let r=f.send({type:'native-theme-status'},popup);assert.equal(r.fullscreen,true);assert.equal(r.cover,false);
 f.setStatus(true,true);r=f.send({type:'native-theme-status'},popup);assert.equal(r.cover,true);assert.deepEqual(Object.keys(r).sort(),['backdrop','cover','fullscreen','ok','theme','wave']);
 assert.equal(f.send({type:'native-theme-status'},{id:'other'}),undefined);
 assert.equal(f.send({type:'native-theme-status'},{id:'fixture',tab:{id:5}}),undefined);
 f.hide();assert.equal(f.send({type:'native-theme-status'},popup).fullscreen,false);
});

test('native wave status reports theme, cover, wave and backdrop independently',async()=>{
 const f=fixture(),popup={id:'fixture',url:ext+'popup.html'};await wait();f.setStatus(false,true,true,true,true);let r=f.send({type:'native-theme-status'},popup);assert.deepEqual({...r},{ok:true,fullscreen:false,wave:true,cover:true,theme:true,backdrop:true});
 f.setStatus(false,false,true,true,true);r=f.send({type:'native-theme-status'},popup);assert.equal(r.cover,false);assert.equal(r.backdrop,true);
 f.hide();r=f.send({type:'native-theme-status'},popup);assert.equal(r.wave,false);assert.equal(r.backdrop,false);assert.equal(r.theme,true);
});
test('diagnostic report is bounded structural metadata with no account, text, URL or CSS content',async()=>{
 const f=fixture(),popup={id:'fixture',url:ext+'popup.html'},req={type:'native-wave-diagnostics'};await wait();f.setStatus(false,false,false,true,false);
 const node={tagName:'DIV',className:'VibePage_background__hash account-secret987',getClientRects:()=>[{}],getBoundingClientRect:()=>({width:1220,height:760}),styleData:{backgroundImage:'url("https://private.example/account-secret987")',opacity:'.75',visibility:'visible'},pseudos:{'::before':{backgroundImage:'linear-gradient(red,blue)',opacity:'.4'}},textContent:'PRIVATE SONG TEXT',src:'https://private.example/file',outerHTML:'<secret>PRIVATE SONG TEXT</secret>'};
 for(let i=0;i<200;i++)f.candidates.push({...node});
 assert.equal(f.send(req,{id:'other'}),undefined);assert.equal(f.send(req,{id:'fixture',url:ext+'worker.js'}),undefined);assert.equal(f.send(req,{id:'fixture',tab:{id:5}}),undefined);
 const r=f.send(req,popup);assert.equal(r.ok,true);assert.equal(typeof r.report,'string');assert.ok(r.report.length<=3500);assert.match(r.report,/VibePage_background/);assert.match(r.report,/1220x760/);assert.match(r.report,/bg=image/);assert.match(r.report,/before=gradient/);assert.match(r.report,/opacity=0\.75/);assert.match(r.report,/theme=1/);assert.doesNotMatch(r.report,/https?:|account-secret987|account-private123|PRIVATE SONG TEXT|<secret>|linear-gradient\(/);assert.equal(f.frames.length,0);assert.equal(f.messages.length,0);
});

test('wave-home classification works with disabled theme and backdrop claim requires effective shell background',async()=>{
 const f=fixture({setting:false}),popup={id:'fixture',url:ext+'popup.html'};await wait();f.setRoute('/');let r=f.send({type:'native-theme-status'},popup);assert.equal(r.wave,true);assert.equal(r.theme,false);assert.equal(r.backdrop,false);
 f.set(true);f.setStatus(false,true,true,true,true);f.setShellBackground('none');r=f.send({type:'native-theme-status'},popup);assert.equal(r.backdrop,false);f.setShellBackground('linear-gradient(red,black)');assert.equal(f.send({type:'native-theme-status'},popup).backdrop,true);
 const report=f.send({type:'native-wave-diagnostics'},popup).report;assert.match(report,/route=wave-home/);assert.match(report,/decoration-hidden=/);assert.doesNotMatch(report,/https?:/);
});

test('visible native fullscreen takes precedence over wave-home route',async()=>{
 const f=fixture(),popup={id:'fixture',url:ext+'popup.html'};await wait();f.setRoute('/');f.setStatus(true,true,true,true,true);const r=f.send({type:'native-theme-status'},popup);assert.equal(r.fullscreen,true);assert.equal(r.wave,false);
});

test('diagnostics identify visible right cover candidates, approved selection origin and path category without leaking private source data',async()=>{
 const raw='https://avatars.mds.yandex.net/get-music-content/private-bucket/SECRET_ASSET/96x96?token=TOKEN_123';
 const make=(tag,left,top,w,h,extra={})=>({tagName:tag,className:'CoverImage_root__secretHash account-private',getAttribute:name=>name==='data-test-id'?'VIBE_ALBUM_COVER':null,getClientRects:()=>[{}],getBoundingClientRect:()=>({left,top,width:w,height:h,right:left+w,bottom:top+h}),styleData:{backgroundImage:'none',opacity:'1'},textContent:'PRIVATE SONG',...extra});
 const img=make('IMG',950,310,96,96,{currentSrc:raw,complete:true,naturalWidth:96,naturalHeight:96,getAttribute:name=>name==='aria-hidden'?'true':name==='data-test-id'?'VIBE_ALBUM_COVER':null});
 const css=make('DIV',1000,690,88,88,{styleData:{backgroundImage:'url("https://music.yandex.ru/images/covers/private.jpg?token=SECRET")',opacity:'1'},pseudos:{'::before':{backgroundImage:'linear-gradient(red,blue)',opacity:'.5'}}});
 const left=make('IMG',120,200,96,96,{currentSrc:'https://evil.example/LEFT_SECRET',complete:true,naturalWidth:96,naturalHeight:96});
 const f=fixture({snapshot:{kind:'vibe-geometry',source:'img',url:raw,img,title:'PRIVATE SONG',artist:'PRIVATE ARTIST',key:'PRIVATE KEY'}});await wait();f.setStatus(false,true,true,true,true);f.candidates.push(img,css,left);
 const originalQuery=f.doc.querySelectorAll;f.doc.querySelectorAll=selector=>selector==='[data-fc-art-blur="on"]'?[img]:originalQuery(selector);
 const popup={id:'fixture',url:ext+'popup.html'},report=f.send({type:'native-wave-diagnostics'},popup).report;
 assert.match(report,/selected kind=vibe-geometry.*source=yandex-cdn\/music-content.*loaded=1.*ariaHidden=1/);assert.match(report,/artBlur=1/);
 const squares=report.split('\n').filter(l=>l.startsWith('square '));assert.equal(squares.length,2);
 assert.match(squares[0],/96x96.*place=right-middle.*loaded=1.*source=yandex-cdn\/music-content/);assert.match(squares[0],/VIBE_ALBUM_COVER/);assert.match(squares[0],/ariaHidden=1/);
 assert.match(squares[1],/88x88.*bg=image.*before=gradient.*place=right-bottom.*loaded=-.*source=same-origin\/cover/);assert.match(squares[1],/ariaHidden=0/);
 assert.doesNotMatch(report,/https?:|SECRET_ASSET|TOKEN_123|private-bucket|private\.jpg|secretHash|account-private|PRIVATE SONG|PRIVATE ARTIST|PRIVATE KEY|LEFT_SECRET/);assert.ok(report.length<=3500);assert.equal(f.send({type:'native-theme-status'},popup).cover,true);
});

test('current Music avatars CDN is classified by exact host without exposing its URL',async()=>{
 const raw='https://music-avatars.music.yandex.net/get-music-content/user-private/unique_asset/400x400';
 const f=fixture({snapshot:{kind:'vibe-cover',url:raw,source:'img'}});await wait();const r=f.send({type:'native-wave-diagnostics'},{id:'fixture',url:ext+'popup.html'});
 assert.match(r.report,/selected kind=vibe-cover.*source=yandex-cdn\/music-content/);assert.doesNotMatch(r.report,/music-avatars|user-private|unique_asset|https?:/);
 const spoof=fixture({snapshot:{kind:'none',url:raw.replace('music.yandex.net','music.yandex.net.evil.example')}});await wait();assert.match(spoof.send({type:'native-wave-diagnostics'},{id:'fixture',url:ext+'popup.html'}).report,/source=https-other\/music-content/);
});
