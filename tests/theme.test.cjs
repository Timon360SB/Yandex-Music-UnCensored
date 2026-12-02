const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=path.join(__dirname,'../extension/theme.js');
const script=fs.existsSync(source)?fs.readFileSync(source,'utf8'):'';
const wait=()=>new Promise(r=>setImmediate(r));
const artwork=(src,title='Трек')=>({title,artist:'Артист',artwork:[{src,sizes:'400x400',type:'image/jpeg'}]});
const A='https://avatars.mds.yandex.net/get-music-content/123/abc/400x400',B='https://avatars.yandex.net/get-music-content/123/def/400x400';
class Target{
 constructor(){this.listeners={}}
 addEventListener(type,fn){(this.listeners[type]??=new Set()).add(fn)}
 removeEventListener(type,fn){this.listeners[type]?.delete(fn)}
 fire(type){for(const fn of Array.from(this.listeners[type]??[]))fn({target:this})}
}
class Element{
 constructor(tag){this.tagName=tag.toUpperCase();this.attributes={};this.children=[];this.parentNode=null;this.hidden=false;this.className='';this.textContent='';this.style={values:{},setProperty:(name,val)=>{this.style.values[name]=String(val)},removeProperty:name=>{delete this.style.values[name]},getPropertyValue:name=>this.style.values[name]||''}}
 setAttribute(name,val){this.attributes[name]=String(val)}
 getAttribute(name){return this.attributes[name]??null}
 removeAttribute(name){delete this.attributes[name]}
 append(child){if(child.parentNode)child.remove();this.children.push(child);child.parentNode=this}
 appendChild(child){this.append(child);return child}
 remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(c=>c!==this);this.parentNode=null}
 get isConnected(){return !!this.parentNode||this.tagName==='HTML'}
 closest(selector){for(let node=this;node;node=node.parentNode){for(const item of selector.split(',')){if(item==='[hidden]'&&node.hidden||item==='[aria-hidden="true"]'&&node.getAttribute('aria-hidden')==='true')return node;const cls=/\[class\*="([^"]+)"\]/.exec(item);if(cls&&node.className.includes(cls[1])||node.matches(item))return node}}return null}
 matches(selector){return selector.split(',').some(item=>{item=item.trim();const cls=/\[class\*="([^"]+)"\]/.exec(item),id=/\[(data-test-id|data-testid)="([^"]+)"\]/.exec(item);return cls?this.className.includes(cls[1])&&(!item.includes('albumCover_hidden')||!this.className.includes('albumCover_hidden')):id?this.getAttribute(id[1])===id[2]:item==='*'||item===this.tagName.toLowerCase()||item==='source[srcset]'&&this.tagName==='SOURCE'&&!!this.getAttribute('srcset')})}
 getClientRects(){return this.hidden?[]:[{}]}
 getBoundingClientRect(){return {width:64,height:64,top:650,bottom:714}}
 querySelectorAll(selector){const list=[];for(const child of this.children){if(child.matches(selector)||selector==='img'&&child.tagName==='IMG'||selector.includes('FullscreenPlayerDesktopPoster_cover__')&&child.className.includes('FullscreenPlayerDesktopPoster_cover__')||selector.includes('FullscreenPlayerDesktopPoster_root__')&&child.className.includes('FullscreenPlayerDesktopPoster_root__')||selector.includes('FullscreenPlayerDesktopContent_title__')&&child.className.includes('FullscreenPlayerDesktopContent_title__')||selector.includes('FullscreenPlayerDesktopContent_artists__')&&child.className.includes('FullscreenPlayerDesktopContent_artists__')||selector.includes('VibePage_albumCover')&&child.className.includes('VibePage_albumCover')&&!child.className.includes('VibePage_albumCover_hidden')||selector.includes('VibePlayerBar_root')&&child.className.includes('VibePlayerBar_root')||selector.includes('VibePage_playerBlock')&&child.className.includes('VibePage_playerBlock')||selector.includes('VibePlayerbarMeta_trackNameText')&&child.className.includes('VibePlayerbarMeta_trackNameText')||selector.includes('VibePlayerbarMeta_author')&&child.className.includes('VibePlayerbarMeta_author'))list.push(child);list.push(...child.querySelectorAll(selector))}return list}
}
function fixture({initial,metadata,initialRead,presets={},pathname="/home"}={}){
 const doc=new Target();doc.documentElement=new Element('html');doc.body=new Element('body');doc.documentElement.append(doc.body);doc.hidden=false;
 const win=new Target(),timers=new Map(),timeouts=new Map(),storage=[],loads=[],bars=[],vibes=[],vibeBars=[],fullscreens=[];let serial=0;
 let nav={mediaSession:{metadata:metadata||null}};
 doc.querySelectorAll=selector=>selector.includes('PLAYERBAR_DESKTOP_COVER_CONTAINER')?doc.body.querySelectorAll(selector):selector.includes('FullscreenPlayerDesktop_root__')?fullscreens:selector.includes('VibePage_root')?vibes:selector.includes('VibePlayerBar_root')?vibeBars:selector.includes('PlayerBar')?bars:[];
 doc.getElementById=id=>doc.body.children.find(n=>n.id===id)||null;
 doc.createElement=tag=>tag==='canvas'?{width:0,height:0,getContext(){let img;return {drawImage(source){img=source;if(img.tainted)throw Error('SecurityError')},getImageData(){const color=img.pixel||[40,110,220];return {data:Uint8ClampedArray.from([...color,255,...color,255,...color,255])}}}}}:new Element(tag);
 class ImageMock{constructor(){this.width=this.height=this.naturalWidth=this.naturalHeight=400}set src(v){this._src=v;if(v)loads.push(this)}get src(){return this._src}removeAttribute(name){if(name==='src')this._src=''}}
 const chrome={storage:{local:{get:()=>initialRead||Promise.resolve({...(initial===undefined?{}:{themeEnabled:initial}),...presets})},onChanged:{addListener:fn=>storage.push(fn)}}};
 const ctx=vm.createContext({document:doc,window:win,navigator:nav,location:new URL(pathname,'https://music.yandex.ru'),URL,Image:ImageMock,chrome,innerHeight:900,innerWidth:1400,getComputedStyle:(el,pseudo)=>pseudo?(el.pseudos?.[pseudo]||{content:'none'}):({visibility:el.hidden?"hidden":"visible",display:el.hidden?"none":"block",opacity:el.opacity||"1",backgroundImage:el.backgroundImage||"none"}),setInterval:fn=>{timers.set(++serial,fn);return serial},clearInterval:id=>timers.delete(id),setTimeout:fn=>{timeouts.set(++serial,fn);return serial},clearTimeout:id=>timeouts.delete(id)});
 vm.runInContext(script,ctx,{filename:'theme.js'});
 return {doc,win,loads,timers,bars,vibes,vibeBars,fullscreens,nav,api:ctx.FKThemeState,root:doc.documentElement,prop:name=>doc.documentElement.style.getPropertyValue(name),setEnabled:v=>storage.forEach(fn=>fn({themeEnabled:{newValue:v}},'local')),change:(values,area='local')=>storage.forEach(fn=>fn(Object.fromEntries(Object.entries(values).map(([k,v])=>[k,{newValue:v}])),area)),tick:()=>Array.from(timers.values()).forEach(fn=>fn()),setMetadata:v=>{nav.mediaSession.metadata=v},hide:()=>{doc.hidden=true;doc.fire('visibilitychange')},show:()=>{doc.hidden=false;doc.fire('visibilitychange')},playerImage:(src,pixel)=>{const bar=new Element('div'),img=new Element('img');img.src=src;img.currentSrc=src;img.naturalWidth=img.naturalHeight=64;img.complete=true;img.pixel=pixel;doc.body.append(bar);bar.append(img);bars.push(bar);return img},vibeImage:(src,pixel,{hidden=false,kind='cover'}={})=>{const wave=new Element('div'),cover=new Element('div'),img=new Element('img');wave.className=kind==='player'?'VibePlayerBar_root__fixture':'VibePage_root__fixture';cover.className=kind==='promo'?'VibePage_artistCover__fixture':'VibePage_albumCover__fixture'+(hidden?' VibePage_albumCover_hidden__fixture':'');img.src=img.currentSrc=src;img.naturalWidth=img.naturalHeight=90;img.complete=true;img.pixel=pixel;img.getBoundingClientRect=()=>({width:90,height:90,top:370,bottom:460,left:800,right:890});doc.body.append(wave);wave.append(cover);cover.append(img);if(kind==='player')vibeBars.push(wave);else vibes.push(wave);return img},fullscreenImage:(src,pixel,{hidden=false,title='Текущая песня',artist='Текущий артист',background=false}={})=>{const screen=new Element('div'),poster=new Element('div'),cover=new Element(background?'div':'img'),track=new Element('h1'),author=new Element('p');screen.className='FullscreenPlayerDesktop_root___fixture FullscreenPlayerDesktop_important__fixture';screen.hidden=hidden;screen.getBoundingClientRect=()=>({width:1400,height:900,top:0,bottom:900,left:0,right:1400});poster.className='FullscreenPlayerDesktopPoster_root__fixture';cover.className='FullscreenPlayerDesktopPoster_cover__fixture';cover.src=cover.currentSrc=src;cover.naturalWidth=cover.naturalHeight=400;cover.complete=true;cover.pixel=pixel;cover.getBoundingClientRect=()=>({width:400,height:400,top:200,bottom:600,left:500,right:900});if(background)cover.backgroundImage=`url("${src}")`;track.className='FullscreenPlayerDesktopContent_title__fixture';track.textContent=title;author.className='FullscreenPlayerDesktopContent_artists__fixture';author.textContent=artist;doc.body.append(screen);screen.append(poster);poster.append(cover);screen.append(track);screen.append(author);fullscreens.push(screen);return {screen,cover,poster,track,author}}};
}
test('theme defaults to enabled, explicit off creates no DOM, artwork requests or timers',async()=>{
 const defaultTheme=fixture({metadata:artwork(A)});await wait();assert.equal(defaultTheme.root.getAttribute('data-fc-theme'),'on');assert.equal(defaultTheme.prop('--fc-cover'),`url("${A}")`);
 const f=fixture({initial:false,metadata:artwork(A)});await wait();assert.equal(f.root.getAttribute('data-fc-theme'),null);assert.equal(f.doc.getElementById('fc-atmosphere'),null);assert.equal(f.loads.length,0);assert.equal(f.timers.size,0);
});
test('enabling adds isolated theme with approved cover and disabling cleans owned state',async()=>{
 const f=fixture({metadata:artwork(A)});await wait();f.setEnabled(true);assert.equal(f.root.getAttribute('data-fc-theme'),'on');assert.equal(f.doc.getElementById('fc-atmosphere').parentNode,f.doc.body);assert.equal(f.prop('--fc-cover'),`url("${A}")`);assert.match(f.prop('--fc-accent'),/^#[0-9a-f]{6}$/i);assert.match(f.prop('--fc-accent-rgb'),/^\d+,\d+,\d+$/);assert.equal(f.timers.size,1);
 f.setEnabled(false);assert.equal(f.root.getAttribute('data-fc-theme'),null);assert.equal(f.doc.getElementById('fc-atmosphere'),null);assert.equal(f.prop('--fc-cover'),'');assert.equal(f.prop('--fc-accent'),'');assert.equal(f.prop('--fc-accent-rgb'),'');assert.equal(f.timers.size,0);
});
test('metadata allows only trusted HTTPS artwork and reacts to a new valid cover',async()=>{
 const f=fixture({initial:true,metadata:artwork('https://avatars.mds.yandex.net.evil.example/leak')});await wait();assert.equal(f.prop('--fc-cover'),'none');assert.equal(f.loads.length,0);
 for(const source of ['http://avatars.mds.yandex.net/x','https://user:pass@avatars.mds.yandex.net/x','javascript:alert(1)','data:image/svg+xml,x','https://avatars.mds.yandex.net:444/x','https://evil.example/https://avatars.mds.yandex.net/x']){f.setMetadata(artwork(source));f.tick();assert.equal(f.prop('--fc-cover'),'none');assert.equal(f.loads.length,0)}
 f.setMetadata(artwork(A));f.tick();assert.equal(f.prop('--fc-cover'),`url("${A}")`);assert.equal(f.loads.length,1);
 f.setMetadata(artwork(B,'Другой трек'));f.tick();assert.equal(f.prop('--fc-cover'),`url("${B}")`);assert.equal(f.loads.length,2);
});
test('loaded artwork in visible player only supplies local sampled palette',async()=>{
 const f=fixture({initial:true});f.playerImage(A,[235,20,20]);await wait();assert.equal(f.prop('--fc-cover'),`url("${A}")`);assert.equal(f.loads.length,0);const accent=f.prop('--fc-accent');
 f.bars[0].children[0].pixel=[20,140,235];f.bars[0].children[0].src=f.bars[0].children[0].currentSrc=B;f.tick();assert.equal(f.prop('--fc-cover'),`url("${B}")`);assert.notEqual(f.prop('--fc-accent'),accent);assert.equal(f.loads.length,0);
 const outside=new Element('img');outside.src='https://avatars.mds.yandex.net/elsewhere';outside.complete=true;f.doc.body.append(outside);f.bars.length=0;f.tick();assert.equal(f.prop('--fc-cover'),'none');
});
test('late artwork callbacks cannot overwrite a switched cover or restore disabled theme',async()=>{
 const f=fixture({initial:true,metadata:artwork(A)});await wait();const old=f.loads[0],late=old.onload;
 f.setMetadata(artwork(B,'Другой трек'));f.tick();const current=f.loads[1];current.pixel=[20,120,240];current.onload();const accent=f.prop('--fc-accent');
 old.pixel=[240,30,30];late();assert.equal(f.prop('--fc-cover'),`url("${B}")`);assert.equal(f.prop('--fc-accent'),accent);
 f.setMetadata(artwork(A));f.tick();const next=f.loads.at(-1),callback=next.onload;f.setEnabled(false);callback();assert.equal(f.prop('--fc-accent'),'');assert.equal(f.root.getAttribute('data-fc-theme'),null);
});
test('hidden page stops polling and resumes for a changed artwork when visible',async()=>{
 const f=fixture({initial:true,metadata:artwork(A)});await wait();assert.equal(f.timers.size,1);f.hide();assert.equal(f.timers.size,0);f.setMetadata(artwork(B));f.show();assert.equal(f.timers.size,1);assert.equal(f.prop('--fc-cover'),`url("${B}")`);f.setEnabled(false);f.show();assert.equal(f.timers.size,0);
});
test('late initial storage read cannot undo a new setting',async()=>{
 let resolve;const initialRead=new Promise(r=>resolve=r);const f=fixture({initialRead,metadata:artwork(A)});f.setEnabled(true);resolve({themeEnabled:false});await wait();assert.equal(f.root.getAttribute('data-fc-theme'),'on');f.setEnabled(false);assert.equal(f.timers.size,0);
});
test('approved local player artwork that finishes loading late can replace a deterministic fallback',async()=>{
 const f=fixture({initial:true});const local=f.playerImage(A,[235,20,20]);local.complete=false;await wait();assert.equal(f.loads.length,1);const prior=f.prop('--fc-accent');f.loads[0].onerror();local.complete=true;f.tick();assert.notEqual(f.prop('--fc-accent'),prior);assert.equal(f.loads.length,1);
});
test('only artwork paths and images visible within lower player region are eligible',async()=>{
 const f=fixture({initial:true,metadata:artwork('https://avatars.mds.yandex.net/not-music/x')});await wait();assert.equal(f.prop('--fc-cover'),'none');
 f.setMetadata(artwork('https://music.yandex.ru/account/action.svg'));f.tick();assert.equal(f.prop('--fc-cover'),'none');
 f.setMetadata(null);const offscreen=f.playerImage(A,[235,20,20]);offscreen.getBoundingClientRect=()=>({width:64,height:64,top:980,bottom:1044});f.tick();assert.equal(f.prop('--fc-cover'),'none');
 offscreen.getBoundingClientRect=()=>({width:64,height:64,top:820,bottom:884});f.tick();assert.equal(f.prop('--fc-cover'),`url("${A}")`);
});

test('preset settings update immediately, without restarting artwork sampling',async()=>{
 const f=fixture({initial:true,metadata:artwork(A)});await wait();
 assert.equal(f.root.getAttribute('data-fc-stage-mode'),'cover');assert.equal(f.prop('--fc-stage-intensity'),'0.65');
 const active=f.loads[0],handler=active.onload;
 f.change({stageMode:'pulse',stageIntensity:30});
 assert.equal(f.root.getAttribute('data-fc-stage-mode'),'pulse');assert.equal(f.prop('--fc-stage-intensity'),'0.3');
 assert.equal(f.loads.length,1);assert.equal(active.onload,handler);assert.equal(f.timers.size,1);
 f.hide();f.change({stageMode:'orbit',stageIntensity:100});assert.equal(f.root.getAttribute('data-fc-stage-mode'),'orbit');assert.equal(f.prop('--fc-stage-intensity'),'1');
 f.setEnabled(false);assert.equal(f.root.getAttribute('data-fc-stage-mode'),null);assert.equal(f.prop('--fc-stage-intensity'),'');
 f.setEnabled(true);f.show();assert.equal(f.root.getAttribute('data-fc-stage-mode'),'orbit');assert.equal(f.prop('--fc-stage-intensity'),'1');
});
test('preset values are allowlisted and finite, never treated as CSS or URLs',async()=>{
 const f=fixture({initial:true,presets:{stageMode:'orbit',stageIntensity:0}});await wait();
 assert.equal(f.root.getAttribute('data-fc-stage-mode'),'orbit');assert.equal(f.prop('--fc-stage-intensity'),'0');
 f.change({stageMode:'https://example.net',stageIntensity:'100'});assert.equal(f.root.getAttribute('data-fc-stage-mode'),'cover');assert.equal(f.prop('--fc-stage-intensity'),'0.65');
 f.change({stageMode:'pulse',stageIntensity:120});assert.equal(f.root.getAttribute('data-fc-stage-mode'),'pulse');assert.equal(f.prop('--fc-stage-intensity'),'1');
 f.change({stageMode:'orbit',stageIntensity:-25});assert.equal(f.prop('--fc-stage-intensity'),'0');
 f.change({stageIntensity:NaN});assert.equal(f.prop('--fc-stage-intensity'),'0.65');
 f.change({stageMode:'pulse',stageIntensity:20},'sync');assert.equal(f.root.getAttribute('data-fc-stage-mode'),'orbit');assert.equal(f.prop('--fc-stage-intensity'),'0.65');
});
test('late initial read merges each key without overwriting newer preset or enabled settings',async()=>{
 let resolve;const f=fixture({initialRead:new Promise(r=>resolve=r)});
 f.change({stageMode:'orbit',stageIntensity:20});resolve({themeEnabled:true,stageMode:'pulse',stageIntensity:95});await wait();
 assert.equal(f.root.getAttribute('data-fc-theme'),'on');assert.equal(f.root.getAttribute('data-fc-stage-mode'),'orbit');assert.equal(f.prop('--fc-stage-intensity'),'0.2');
 let resolve2;const g=fixture({initialRead:new Promise(r=>resolve2=r)});
 g.setEnabled(true);resolve2({themeEnabled:false,stageMode:'pulse',stageIntensity:85});await wait();
 assert.equal(g.root.getAttribute('data-fc-theme'),'on');assert.equal(g.root.getAttribute('data-fc-stage-mode'),'pulse');assert.equal(g.prop('--fc-stage-intensity'),'0.85');
});


test('current track in center of native My Wave works even without bottom bar or MediaSession artwork',async()=>{
 const f=fixture({initial:true});const local=f.vibeImage(A,[230,30,40]);await wait();
 assert.equal(f.prop('--fc-cover'),`url("${A}")`);assert.equal(f.loads.length,0);assert.equal(f.root.getAttribute('data-fc-has-cover'),'on');
 assert.equal(f.api.getCurrentTrack().img,local);assert.equal(f.api.getCurrentTrack().kind,'vibe-cover');
 f.setEnabled(false);assert.equal(f.api.getCurrentTrack(),null);assert.equal(f.root.getAttribute('data-fc-has-cover'),null);
});
test('My Wave cover is preferred over stale metadata, but equivalent metadata artwork provides better resolution',async()=>{
 const f=fixture({initial:true,metadata:artwork(B)});const local=f.vibeImage(A,[230,30,40]);await wait();assert.equal(f.prop('--fc-cover'),`url("${A}")`);
 const big=A.replace('400x400','800x800');f.setMetadata(artwork(big));f.tick();assert.equal(f.prop('--fc-cover'),`url("${big}")`);assert.equal(f.api.getCurrentTrack().img,local);assert.equal(f.loads.length,0);
});
test('My Wave fallback ignores hidden native covers and promo artwork, accepts visible VibePlayerBar art above footer',async()=>{
 const f=fixture({initial:true});f.vibeImage(B,[20,30,200],{kind:'promo'});f.vibeImage(A,[230,30,40],{hidden:true});await wait();assert.equal(f.prop('--fc-cover'),'none');assert.equal(f.root.getAttribute('data-fc-has-cover'),null);
 const local=f.vibeImage(B,[40,150,240],{kind:'player'});f.tick();assert.equal(f.prop('--fc-cover'),`url("${B}")`);assert.equal(f.api.getCurrentTrack().img,local);assert.equal(f.api.getCurrentTrack().kind,'vibe-player');
 f.vibeBars.length=0;f.tick();assert.equal(f.prop('--fc-cover'),'none');assert.equal(f.root.getAttribute('data-fc-has-cover'),null);
});
test('ambiguous or untrusted artwork in My Wave is ignored',async()=>{
 const f=fixture({initial:true});f.vibeImage(A,[100,30,40]);f.vibeImage(B,[70,30,200]);await wait();assert.equal(f.prop('--fc-cover'),'none');
 f.vibes.length=0;f.vibeImage('https://avatars.mds.yandex.net.evil.example/get-music-content/123/abc/400x400');f.tick();assert.equal(f.prop('--fc-cover'),'none');assert.equal(f.loads.length,0);
});


test('small verified My Wave avatars use larger rendition of the same cover, without changing arbitrary paths or signed URLs',async()=>{
 const f=fixture({initial:true});const local=f.vibeImage(A.replace('400x400','100x100'),[220,20,40]);await wait();
 assert.equal(f.prop('--fc-cover'),`url("${A.replace('400x400','600x600')}")`);assert.equal(f.api.getCurrentTrack().img,local);assert.equal(f.loads.length,0);assert.equal(f.prop('--fc-cover-fallback'),`url("${A.replace('400x400','100x100')}")`);
 const signed=A.replace('400x400','100x100')+'?signature=example';local.src=local.currentSrc=signed;f.tick();assert.equal(f.prop('--fc-cover'),`url("${signed}")`);
});


test('removing explicit off preference restores default while malformed setting stays off',async()=>{
 const f=fixture({initial:false,metadata:artwork(A)});await wait();f.setEnabled('false');assert.equal(f.root.getAttribute('data-fc-theme'),null);f.setEnabled(undefined);assert.equal(f.root.getAttribute('data-fc-theme'),'on');f.setEnabled(null);assert.equal(f.root.getAttribute('data-fc-theme'),null);
});


test('current My Wave DOM title/artist override stale MediaSession text, without claiming stale metadata',async()=>{
 const f=fixture({initial:true,metadata:artwork(B,'Предыдущий')});f.vibeImage(A,[220,30,40]);await wait();assert.equal(f.api.getCurrentTrack().title,'');
 const player=f.vibeImage(A,[220,30,40],{kind:'player'});const bar=f.vibeBars[0];
 const title=new Element('span'),artist=new Element('span');title.className='VibePlayerbarMeta_trackNameText__fixture';title.textContent='Текущий';artist.className='VibePlayerbarMeta_author__fixture';artist.textContent='Новый артист';bar.append(title);bar.append(artist);f.tick();
 assert.equal(f.api.getCurrentTrack().title,'Текущий');assert.equal(f.api.getCurrentTrack().artist,'Новый артист');
});


test('native fullscreen on existing playlist route uses its actual poster, not stale metadata or underlying wave',async()=>{
 const f=fixture({initial:true,pathname:'/playlists/123',metadata:artwork(B,'Предыдущий')});f.vibeImage(B,[22,100,230]);const local=f.fullscreenImage(A,[230,30,40]);await wait();
 assert.equal(f.prop('--fc-cover'),`url("${A.replace('400x400','800x800')}")`);assert.equal(f.api.getCurrentTrack().img,local.cover);assert.equal(f.api.getCurrentTrack().kind,'fullscreen');assert.equal(f.api.getCurrentTrack().title,'Текущая песня');assert.equal(f.api.getCurrentTrack().artist,'Текущий артист');assert.equal(local.screen.getAttribute('data-fc-fullscreen'),'on');assert.equal(f.doc.getElementById('fc-atmosphere'),null);assert.equal(f.doc.body.children.length,2,'no new synthetic fullscreen DOM');
 local.screen.hidden=true;f.tick();assert.equal(local.screen.getAttribute('data-fc-fullscreen'),null);assert.equal(f.prop('--fc-cover'),`url("${B}")`);assert.ok(f.doc.getElementById('fc-atmosphere'));
 local.screen.hidden=false;f.tick();assert.equal(local.screen.getAttribute('data-fc-fullscreen'),'on');const next=f.fullscreenImage(B,[20,30,230]);local.screen.hidden=true;f.tick();assert.equal(local.screen.getAttribute('data-fc-fullscreen'),null);assert.equal(next.screen.getAttribute('data-fc-fullscreen'),'on');f.setEnabled(false);assert.equal(next.screen.getAttribute('data-fc-fullscreen'),null);assert.equal(f.doc.getElementById('fc-atmosphere'),null);assert.equal(f.prop('--fc-cover'),'');
});

test('fullscreen recognizes trusted exact poster background when native uses a CSS image; rejects untrusted or stale title',async()=>{
 const f=fixture({initial:true,pathname:'/playlists/abc',metadata:artwork(B,'Предыдущий')});const local=f.fullscreenImage(A,[230,40,30],{background:true});await wait();assert.equal(f.prop('--fc-cover'),`url("${A.replace('400x400','800x800')}")`);assert.equal(f.api.getCurrentTrack().kind,'fullscreen');assert.equal(f.api.getCurrentTrack().img,null);
 local.cover.backgroundImage='url("https://evil.example/cover.png")';f.tick();assert.equal(f.prop('--fc-cover'),'none');assert.equal(local.screen.getAttribute('data-fc-fullscreen'),'on');assert.equal(f.root.getAttribute('data-fc-has-cover'),null);
});

test('hidden or undersized fullscreen modal is not selected',async()=>{
 const f=fixture({initial:true,metadata:artwork(B)});const local=f.fullscreenImage(A,[220,40,50],{hidden:true});await wait();assert.equal(local.screen.getAttribute('data-fc-fullscreen'),null);assert.equal(f.prop('--fc-cover'),`url("${B}")`);local.screen.hidden=false;local.screen.getBoundingClientRect=()=>({width:40,height:40,top:50,bottom:90,left:50,right:90});f.tick();assert.equal(local.screen.getAttribute('data-fc-fullscreen'),null);
});


test('native fullscreen does not reuse an underlying bar image if actual poster is absent',async()=>{
 const f=fixture({initial:true,pathname:'/playlists/xyz'});f.playerImage(B,[22,100,230]);const local=f.fullscreenImage('https://untrusted.example/invalid.png',[99,100,120]);await wait();assert.equal(f.prop('--fc-cover'),'none');assert.equal(local.screen.getAttribute('data-fc-fullscreen'),'on');assert.equal(f.root.getAttribute('data-fc-has-cover'),null);
 local.screen.hidden=true;f.tick();assert.equal(f.prop('--fc-cover'),`url("${B}")`);
});

test('already original native fullscreen artwork keeps its full-resolution variant',async()=>{
 const original=A.replace('400x400','orig');const f=fixture({initial:true,metadata:artwork(A,'Текущая песня')});const local=f.fullscreenImage(original,[220,30,40]);await wait();assert.equal(f.prop('--fc-cover'),`url("${original}")`);assert.equal(f.api.getCurrentTrack().img,local.cover);assert.equal(f.loads.length,0);
});


function nativeWave(f,{src=A, cssImage=false, exact=true, lazy=false}={}){
 const shell=new Element('main'),wave=new Element('section'),cover=new Element('div'),image=new Element(cssImage?'div':'img'),title=new Element('p');
 shell.className='DefaultLayout_rootNewVibe__shell';wave.className='VibePage_root__page';cover.className=exact?'VibePage_albumCover__native':'otherCover';title.className='VibePlayerbarMeta_trackNameText__native';title.textContent='Текущая песня';
 shell.getBoundingClientRect=()=>({width:1400,height:900,top:0,bottom:900,left:0,right:1400});wave.getBoundingClientRect=()=>({width:1180,height:900,top:0,bottom:900,left:220,right:1400});cover.getBoundingClientRect=image.getBoundingClientRect=()=>({width:90,height:90,top:480,bottom:570,left:940,right:1030});
 image.naturalWidth=image.naturalHeight=90;image.complete=true;image.pixel=[200,30,40];
 if(cssImage)cover.backgroundImage=`url("${src}")`;else if(lazy){image.currentSrc=image.src='data:image/gif;base64,xxx';image.setAttribute('data-src',src)}else image.currentSrc=image.src=src;
 f.doc.body.append(shell);shell.append(wave);wave.append(cover);wave.append(title);if(!cssImage)cover.append(image);f.vibes.push(wave);return {shell,wave,cover,image,title};
}

test('native wave shell gets independent markers even with invalid/missing cover; fullscreen and off restore both',async()=>{
 const f=fixture({initial:true,pathname:'/home'}),w=nativeWave(f,{src:'https://invalid.example/cover.png'});await wait();
 assert.equal(f.api.getWaveRoot(),w.wave);assert.equal(f.api.getWaveShell(),w.shell);assert.equal(w.wave.getAttribute('data-fc-wave'),'on');assert.equal(w.shell.getAttribute('data-fc-wave-shell'),'on');assert.equal(f.root.getAttribute('data-fc-has-cover'),null);assert.equal(f.prop('--fc-cover'),'none');assert.equal(f.doc.getElementById('fc-atmosphere'),null);
 w.image.src=w.image.currentSrc=A;f.tick();assert.equal(f.prop('--fc-cover'),`url("${A}")`);assert.equal(f.root.getAttribute('data-fc-has-cover'),'on');
 const full=f.fullscreenImage(B,[10,20,30]);f.tick();assert.equal(w.wave.getAttribute('data-fc-wave'),null);assert.equal(w.shell.getAttribute('data-fc-wave-shell'),null);assert.equal(full.screen.getAttribute('data-fc-fullscreen'),'on');
 full.screen.hidden=true;f.tick();assert.equal(w.wave.getAttribute('data-fc-wave'),'on');assert.equal(w.shell.getAttribute('data-fc-wave-shell'),'on');assert.equal(full.screen.getAttribute('data-fc-fullscreen'),null);
 w.wave.hidden=true;f.tick();assert.equal(w.wave.getAttribute('data-fc-wave'),null);assert.equal(w.shell.getAttribute('data-fc-wave-shell'),null);assert.ok(f.doc.getElementById('fc-atmosphere'));
 w.wave.hidden=false;f.tick();f.setEnabled(false);assert.equal(w.wave.getAttribute('data-fc-wave'),null);assert.equal(w.shell.getAttribute('data-fc-wave-shell'),null);assert.equal(f.doc.getElementById('fc-atmosphere'),null);
});

test('wave exact cover supports CSS image and lazy scheme-less CDN source without sampling placeholder',async()=>{
 const f=fixture({initial:true}),w=nativeWave(f,{src:A,cssImage:true});await wait();assert.equal(f.prop('--fc-cover'),`url("${A}")`);assert.equal(f.api.getCurrentTrack().kind,'vibe-cover');assert.equal(f.api.getCurrentTrack().img,null);
 w.cover.backgroundImage='none';w.wave.remove();f.vibes.length=0;
 const next=nativeWave(f,{src:A.replace('https://','').replace('400x400','100x100'),lazy:true});f.tick();assert.equal(f.prop('--fc-cover'),`url("${A.replace('400x400','600x600')}")`);assert.equal(f.api.getCurrentTrack().img,next.image);assert.ok(f.loads.length>=2,'placeholder not sampled as artwork');
 next.image.currentSrc=B;f.tick();assert.equal(f.prop('--fc-cover'),`url("${B}")`,'selected picture source is authoritative');
});

test('wave conservative geometry accepts current small right-hand cover, rejects left wheel and artist portrait',async()=>{
 const f=fixture({initial:true}),w=nativeWave(f,{src:A,exact:false});const wheel=new Element('img'),portrait=new Element('img');
 wheel.src=wheel.currentSrc=B;wheel.naturalWidth=wheel.naturalHeight=100;wheel.getBoundingClientRect=()=>({width:80,height:80,top:480,bottom:560,left:300,right:380});w.wave.append(wheel);
 portrait.src=portrait.currentSrc=B;portrait.naturalWidth=portrait.naturalHeight=350;portrait.getBoundingClientRect=()=>({width:350,height:350,top:180,bottom:530,left:850,right:1200});w.wave.append(portrait);
 await wait();assert.equal(f.prop('--fc-cover'),`url("${A}")`);assert.equal(f.api.getCurrentTrack().kind,'vibe-geometry');
 const ambiguous=new Element('img');ambiguous.src=ambiguous.currentSrc=B;ambiguous.naturalWidth=ambiguous.naturalHeight=100;ambiguous.getBoundingClientRect=()=>({width:80,height:80,top:490,bottom:570,left:1150,right:1230});w.wave.append(ambiguous);f.tick();assert.equal(f.prop('--fc-cover'),'none');
});

test('wave neutral fallback rejects stale metadata title when actual album is not known',async()=>{
 const f=fixture({initial:true,metadata:artwork(B,'Предыдущий трек')}),w=nativeWave(f,{src:'https://invalid.example/cover'});await wait();assert.equal(f.prop('--fc-cover'),'none');assert.equal(w.wave.getAttribute('data-fc-wave'),'on');assert.equal(w.shell.getAttribute('data-fc-wave-shell'),'on');
 f.setMetadata(artwork(A,'Текущая песня'));f.tick();assert.equal(f.prop('--fc-cover'),`url("${A}")`);
});


test('hidden album slot cannot reenter artwork via conservative geometry fallback',async()=>{
 const f=fixture({initial:true}),w=nativeWave(f,{src:A});w.cover.className+=' VibePage_albumCover_hidden__native';await wait();assert.equal(f.prop('--fc-cover'),'none');assert.equal(w.wave.getAttribute('data-fc-wave'),'on');assert.equal(w.shell.getAttribute('data-fc-wave-shell'),'on');
});

test('real native 118px VIBE_ALBUM_COVER nested img is visually visible even with aria-hidden, and can be a sibling of VibePage',async()=>{
 const f=fixture({initial:true,metadata:artwork(B,'Предыдущий трек')}),w=nativeWave(f,{src:'https://invalid.example/placeholder',exact:false});w.cover.remove();
 const player=new Element('section'),album=new Element('a'),picture=new Element('picture'),image=new Element('img');
 player.setAttribute('data-test-id','VIBE_PLAYERBAR');album.setAttribute('data-test-id','VIBE_ALBUM_COVER');album.setAttribute('href','/album/1');album.className='VibePage_albumCover__actual';image.setAttribute('data-test-id','ENTITY_COVER_IMAGE');image.setAttribute('aria-hidden','true');album.setAttribute('aria-hidden','true');
 album.getBoundingClientRect=picture.getBoundingClientRect=image.getBoundingClientRect=()=>({width:118,height:118,left:940,right:1058,top:510,bottom:628});image.currentSrc=A;image.src=B;image.complete=true;image.naturalWidth=image.naturalHeight=400;image.pixel=[225,30,40];
 w.shell.append(player);player.append(album);album.append(picture);picture.append(image);await wait();
 assert.equal(f.prop('--fc-cover'),`url("${A}")`);assert.equal(f.api.getCurrentTrack().node,image);assert.equal(f.api.getCurrentTrack().img,image);assert.equal(f.api.getCurrentTrack().source,'img');assert.equal(f.api.getCurrentTrack().kind,'vibe-cover');assert.equal(f.loads.length,0);
 album.opacity='0';f.tick();assert.equal(f.prop('--fc-cover'),'none','visually hidden ancestor is still rejected');album.opacity='1';f.tick();assert.equal(f.prop('--fc-cover'),`url("${A}")`);
});

test('native exact album nested CSS image-set and pseudo-image expose the actual visual node',async()=>{
 const f=fixture({initial:true}),w=nativeWave(f,{src:'https://invalid.example/placeholder',exact:false});w.cover.remove();
 const slot=new Element('div'),inner=new Element('span');slot.setAttribute('data-testid','VIBE_ALBUM_COVER');slot.className='VibePage_albumCover__actual';inner.className='nativeVisual';slot.getBoundingClientRect=inner.getBoundingClientRect=()=>({width:118,height:118,left:930,right:1048,top:500,bottom:618});
 const big=A.replace('400x400','800x800');inner.backgroundImage=`image-set(url("${A}") 1dppx, url("${big}") 2dppx)`;w.wave.append(slot);slot.append(inner);await wait();
 assert.equal(f.prop('--fc-cover'),`url("${big}")`);assert.equal(f.api.getCurrentTrack().node,inner);assert.equal(f.api.getCurrentTrack().source,'background');assert.equal(f.api.getCurrentTrack().img,null);
 inner.backgroundImage='none';inner.pseudos={'::before':{content:'""',backgroundImage:`url("${B}")`,visibility:'visible',display:'block',opacity:'1'}};f.tick();assert.equal(f.prop('--fc-cover'),`url("${B}")`);assert.equal(f.api.getCurrentTrack().source,'pseudo');assert.equal(f.api.getCurrentTrack().node,inner);
});

test('trusted srcset, actual same-origin Next image and displayed noncanonical CDN paths work, but arbitrary proxy targets do not',async()=>{
 const f=fixture({initial:true}),w=nativeWave(f,{src:'data:image/gif;base64,xxx'});w.image.setAttribute('srcset',`${A.replace('400x400','100x100')} 100w, ${A.replace('400x400','800x800')} 800w`);await wait();assert.equal(f.prop('--fc-cover'),`url("${A.replace('400x400','800x800')}")`);assert.equal(f.api.getCurrentTrack().source,'srcset');
 w.image.removeAttribute('srcset');const next=`https://music.yandex.ru/_next/image?url=${encodeURIComponent(A)}&w=400&q=75`;w.image.src=w.image.currentSrc=next;f.tick();assert.equal(f.prop('--fc-cover'),`url("${next}")`);
 const other='https://avatars.mds.yandex.ru/get-artwork/123/track.webp';w.image.src=w.image.currentSrc=other;f.tick();assert.equal(f.prop('--fc-cover'),`url("${other}")`);
 const local='https://music.yandex.ru/_next/static/media/track.webp';w.image.src=w.image.currentSrc=local;f.tick();assert.equal(f.prop('--fc-cover'),`url("${local}")`);
 const bad=`https://music.yandex.ru/_next/image?url=${encodeURIComponent('https://evil.example/track.jpg')}&w=400&q=75`;w.image.src=w.image.currentSrc=bad;f.tick();assert.equal(f.prop('--fc-cover'),'none');
});

test('only actual visible local raster data/blob artwork, never metadata or external blob, is accepted',async()=>{
 const raster='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAALUlEQVR4nGN8KKfBQEvARFPTRy0YtWDUglELRi0YtWDUglELRi0YtWDUAioCAIhMAWewOsfvAAAAAElFTkSuQmCC';
 const f=fixture({initial:true,metadata:artwork(raster)});await wait();assert.equal(f.prop('--fc-cover'),'none');const w=nativeWave(f,{src:raster});f.tick();assert.equal(f.prop('--fc-cover'),`url("${raster}")`);assert.equal(f.api.getCurrentTrack().img,w.image);assert.equal(f.loads.length,0);
 const blob='blob:https://music.yandex.ru/12345678-4321-1234-5432-123456789abc';w.image.src=w.image.currentSrc=blob;f.tick();assert.equal(f.prop('--fc-cover'),`url("${blob}")`);
 w.image.src=w.image.currentSrc='blob:https://evil.example/id';f.tick();assert.equal(f.prop('--fc-cover'),'none');w.image.src=w.image.currentSrc='data:image/svg+xml;base64,'+'YQ=='.repeat(30);f.tick();assert.equal(f.prop('--fc-cover'),'none');
 w.image.src=w.image.currentSrc='data:image/png;base64,'+'a'.repeat(400000);f.tick();assert.equal(f.prop('--fc-cover'),'none');
});

test('shell-wide square background fallback ranks the actual player/title neighbor over distant cover and ignores artist test ID',async()=>{
 const f=fixture({initial:true}),w=nativeWave(f,{src:'https://invalid.example/placeholder',exact:false});w.cover.remove();w.title.setAttribute('data-test-id','VIBE_PLAYERBAR_TRACK_NAME');w.title.getBoundingClientRect=()=>({width:260,height:35,top:610,bottom:645,left:860,right:1120});
 const actual=new Element('div'),other=new Element('div'),artist=new Element('div');actual.backgroundImage=`url("${A}")`;other.backgroundImage=`url("${B}")`;artist.backgroundImage=`url("${B}")`;artist.setAttribute('data-test-id','VIBE_ARTIST_COVER');
 actual.getBoundingClientRect=()=>({width:96,height:96,left:942,right:1038,top:495,bottom:591});other.getBoundingClientRect=()=>({width:96,height:96,left:1105,right:1201,top:495,bottom:591});artist.getBoundingClientRect=()=>({width:96,height:96,left:942,right:1038,top:495,bottom:591});
 w.shell.append(actual);w.shell.append(other);w.shell.append(artist);await wait();assert.equal(f.prop('--fc-cover'),`url("${A}")`);assert.equal(f.api.getCurrentTrack().node,actual);assert.equal(f.api.getCurrentTrack().kind,'vibe-geometry');
 actual.remove();other.remove();f.tick();assert.equal(f.prop('--fc-cover'),'none');
});


test('native reported DIV VIBE_ALBUM_COVER > A > IMG aria-hidden structure works without title/metadata',async()=>{
 const f=fixture({initial:true}),w=nativeWave(f,{src:'https://invalid.example/placeholder',exact:false});w.cover.remove();
 const slot=new Element('div'),link=new Element('a'),img=new Element('img');slot.setAttribute('data-test-id','VIBE_ALBUM_COVER');slot.className='VibePage_albumCover__actual';link.setAttribute('href','/album/1');img.setAttribute('aria-hidden','true');img.setAttribute('data-test-id','ENTITY_COVER_IMAGE');
 slot.getBoundingClientRect=link.getBoundingClientRect=img.getBoundingClientRect=()=>({width:118,height:118,left:940,right:1058,top:510,bottom:628});img.src=img.currentSrc=A;img.complete=true;img.naturalWidth=img.naturalHeight=400;img.pixel=[225,30,40];w.wave.append(slot);slot.append(link);link.append(img);
 await wait();assert.equal(f.prop('--fc-cover'),`url("${A}")`);assert.equal(f.api.getCurrentTrack().img,img);assert.equal(f.api.getCurrentTrack().kind,'vibe-cover');
});

test('raw fallback src does not inherit actual currentSrc trust for local blobs or arbitrary same-origin routes',async()=>{
 const f=fixture({initial:true}),w=nativeWave(f,{src:'https://evil.example/track.jpg'});w.image.src='blob:https://music.yandex.ru/other';await wait();assert.equal(f.prop('--fc-cover'),'none');w.image.src='https://music.yandex.ru/unrecognized-endpoint';f.tick();assert.equal(f.prop('--fc-cover'),'none');
});


test('captured native MHTML music-avatars.music.yandex.net host and exact AlbumCover nested aria-hidden image',async()=>{
 const real='https://music-avatars.music.yandex.net/get-music-content/119639/album-example/400x400';
 const f=fixture({initial:true}),w=nativeWave(f,{src:'https://invalid.example/placeholder',exact:false});w.cover.remove();
 const slot=new Element('div'),container=new Element('div'),link=new Element('a'),img=new Element('img');slot.className='AlbumCover_root__hkDPz VibePage_albumCover__dHtVi';container.className='AlbumCover_coverContainer__NOd_o';container.setAttribute('data-test-id','VIBE_ALBUM_COVER');link.setAttribute('href','/album/1');img.className='AlbumCover_cover__bif8b';img.setAttribute('aria-hidden','true');
 slot.getBoundingClientRect=container.getBoundingClientRect=link.getBoundingClientRect=img.getBoundingClientRect=()=>({width:118,height:118,left:940,right:1058,top:510,bottom:628});img.src=img.currentSrc=real;img.complete=true;img.naturalWidth=img.naturalHeight=400;img.pixel=[225,30,40];w.wave.append(slot);slot.append(container);container.append(link);link.append(img);
 await wait();assert.equal(f.prop('--fc-cover'),`url("${real}")`);assert.equal(f.api.getCurrentTrack().img,img);assert.equal(f.api.getCurrentTrack().kind,'vibe-cover');
 img.src=img.currentSrc=real.replace('400x400','100x100');f.tick();assert.equal(f.prop('--fc-cover'),`url("${real.replace('400x400','600x600')}")`);img.src=img.currentSrc=real.replace('music-avatars.music.yandex.net','music-avatars.music.yandex.net.evil.example');f.tick();assert.equal(f.prop('--fc-cover'),'none');
});

test('captured regular artist page exact PLAYERBAR_DESKTOP_COVER_CONTAINER accepts current hidden-to-ARIA ENTITY_COVER_IMAGE',async()=>{
 const real='https://music-avatars.music.yandex.net/get-music-content/119639/album-example/100x100';const f=fixture({initial:true,pathname:'/artist/123'}),slot=new Element('div'),img=new Element('img');slot.setAttribute('data-test-id','PLAYERBAR_DESKTOP_COVER_CONTAINER');img.setAttribute('data-test-id','ENTITY_COVER_IMAGE');img.setAttribute('aria-hidden','true');img.src=img.currentSrc=real;img.complete=true;img.naturalWidth=img.naturalHeight=100;img.pixel=[225,30,40];f.doc.body.append(slot);slot.append(img);
 await wait();assert.equal(f.prop('--fc-cover'),`url("${real}")`);assert.equal(f.api.getCurrentTrack().kind,'player');assert.equal(f.api.getCurrentTrack().img,img);
});


test('captured MHTML native fullscreen poster uses actual music-avatars host and larger original asset',async()=>{
 const real='https://music-avatars.music.yandex.net/get-music-content/119639/album-example/400x400';const f=fixture({initial:true,pathname:'/artist/123'}),s=f.fullscreenImage(real,[225,30,40]);s.screen.setAttribute('data-test-id','FULLSCREEN_PLAYER_MODAL');s.poster.className='FullscreenPlayerDesktopPoster_root__d__YD FULLSCREEN_PLAYER_POSTER_CONTENT';s.cover.className='FullscreenPlayerDesktopPoster_cover__CDmhM';s.cover.setAttribute('data-test-id','ENTITY_COVER_IMAGE');await wait();assert.equal(f.prop('--fc-cover'),`url("${real.replace('400x400','800x800')}")`);assert.equal(f.api.getCurrentTrack().img,s.cover);assert.equal(f.api.getCurrentTrack().kind,'fullscreen');assert.equal(s.screen.getAttribute('data-fc-fullscreen'),'on');
});
