/* Integration regression fixture: a native My Wave tree with an opaque native
   animation, tiny actual track cover and a much larger clickable artist image.
   The browser/CSS visual companion is in the separate local QA harness. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=name=>fs.readFileSync(path.join(__dirname,'../extension',name),'utf8');
const TRACK='https://avatars.mds.yandex.net/get-music-content/42/track/100x100';
const LARGE='https://avatars.mds.yandex.net/get-music-content/42/track/600x600';
const PROMO='https://avatars.mds.yandex.net/get-music-user/77/artist/800x800';
const wait=()=>new Promise(r=>setImmediate(r));

class Target {
  constructor(){this.listeners={}}
  addEventListener(type,fn){(this.listeners[type]??=new Set()).add(fn)}
  removeEventListener(type,fn){this.listeners[type]?.delete(fn)}
  fire(type){for(const fn of Array.from(this.listeners[type]||[]))fn({target:this})}
}
class El extends Target {
  constructor(tag,cls='',box={left:0,top:0,width:0,height:0}){
    super();this.tagName=tag.toUpperCase();this.className=cls;this.box=box;this.hidden=false;
    this.attributes={};this.children=[];this.parentNode=null;this.textContent='';this.dataset={};
    const vars={};this.style={setProperty:(k,v)=>vars[k]=String(v),getPropertyValue:k=>vars[k]||'',removeProperty:k=>delete vars[k]};
    this.computed={position:'static',overflowX:'visible',overflowY:'visible',opacity:'1',display:'block',visibility:'visible',pointerEvents:'auto',backgroundImage:'none',scale:'none'};
  }
  setAttribute(k,v){this.attributes[k]=String(v)}
  getAttribute(k){if(k==='class')return this.className;if(k==='id')return this.id||null;if(k==='hidden')return this.hidden?'':null;return this.attributes[k]??null}
  removeAttribute(k){delete this.attributes[k]}
  append(...nodes){for(const n of nodes){n.remove();this.children.push(n);n.parentNode=this}}
  appendChild(n){this.append(n);return n}
  remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(c=>c!==this);this.parentNode=null}
  get parentElement(){return this.parentNode}
  get isConnected(){return this.tagName==='HTML'||!!this.parentNode?.isConnected}
  getBoundingClientRect(){const {left,top,width,height}=this.box;return {left,top,width,height,right:left+width,bottom:top+height}}
  getClientRects(){return this.hidden||!this.isConnected?[]:[this.getBoundingClientRect()]}
  contains(n){return n===this||this.children.some(c=>c.contains(n))}
  all(){return this.children.flatMap(n=>[n,...n.all()])}
  matches(selectors){return selectors.split(',').some(raw=>{
    let s=raw.trim();const negatives=[...s.matchAll(/:not\(([^()]*)\)/g)].map(m=>m[1]);s=s.replace(/:not\([^()]*\)/g,'');
    if(negatives.some(x=>this.matches(x)))return false;
    const tag=/^[a-zA-Z][\w-]*/.exec(s);if(tag&&this.tagName!==tag[0].toUpperCase())return false;
    const attrs=[...s.matchAll(/\[([\w-]+)(?:(\*=|=)"([^"]*)"\s*(i)?)?\]/g)];
    for(const [,key,op,value,ignore] of attrs){let actual=this.getAttribute(key);if(actual===null)return false;if(!op)continue;let expected=value;if(ignore){actual=actual.toLowerCase();expected=expected.toLowerCase()}if(op==='='?actual!==expected:!actual.includes(expected))return false}
    const id=/#([\w-]+)/.exec(s);if(id&&this.id!==id[1])return false;
    return !!(tag||attrs.length||id||s==='*');
  })}
  querySelectorAll(s){return this.all().filter(n=>n.matches(s))}
  querySelector(s){return this.querySelectorAll(s)[0]||null}
  closest(s){for(let n=this;n;n=n.parentNode)if(n.matches(s))return n;return null}
  click(){this.fire('click')}
}
function fixture({rootClass='VibePage_root__real',shellClass='DefaultLayout_rootNewVibe__real',coverClass='VibePage_albumCover__real',enabled=true,noCover=false,outside=false,cssArtwork=false,ariaArt=false,exactCover=false,asset=TRACK}={}){
  const doc=new Target();doc.documentElement=new El('html');doc.body=new El('body');doc.documentElement.append(doc.body);doc.hidden=false;
  const root=doc.documentElement,body=doc.body;
  const box=(left,top,width,height)=>({left,top,width,height});
  const shell=new El('div',shellClass,box(0,0,1440,900));body.append(shell);shell.computed.position='relative';shell.computed.backgroundImage='linear-gradient(purple,blue)';
  const nav=new El('aside','NavbarDesktop_root__real',box(0,0,198,900));shell.append(nav);
  const wave=new El('section',rootClass,box(720,0,720,900));shell.append(wave);wave.computed.backgroundImage='linear-gradient(purple,blue)';
  const decorate=(tag,cls)=>{const n=new El(tag,cls,wave.box);n.computed.position='absolute';n.computed.pointerEvents='none';n.computed.backgroundImage='linear-gradient(purple,blue)';wave.append(n);return n};
  const known=decorate('canvas','VibePage_vibeAnimation__real'),fallback=decorate('canvas','OpaqueUnknownNativeCanvas'),promo=decorate('div','VibePage_bigCardPanelBackground_visible__real');
  const artistLink=new El('a','VibeArtistCover_root__real VibePage_artistCover__real',box(920,190,360,400));artistLink.setAttribute('href','#artist');wave.append(artistLink);
  const artist=new El('img','',artistLink.box);artist.src=artist.currentSrc=PROMO;artist.naturalWidth=artist.naturalHeight=800;artist.complete=true;artistLink.append(artist);
  const player=new El('div','VibePage_playerBlock__real',box(830,610,530,250));(outside?shell:wave).append(player);
  const slot=new El('div',coverClass,box(1030,610,outside?118:82,outside?118:82));slot.computed.position='relative';player.append(slot);
  if(exactCover)slot.setAttribute(exactCover==='alias'?'data-testid':'data-test-id','VIBE_ALBUM_COVER');
  const album=new El(cssArtwork?'div':'img','NativeInnerArtwork__real',slot.box);
  if(cssArtwork){album.computed.backgroundImage=`url("${asset}")`;album.computed.backgroundSize='cover'}
  else{album.src=album.currentSrc=asset;album.naturalWidth=album.naturalHeight=100;album.complete=true}
  if(ariaArt){slot.setAttribute('aria-hidden','true');album.setAttribute('aria-hidden','true')}
  if(!noCover)slot.append(album);
  const bar=new El('div','VibePlayerBar_root__real',box(830,710,530,48));player.append(bar);
  const title=new El('span','VibePlayerbarMeta_trackNameText__real',box(900,710,240,40));title.textContent='Current track';title.setAttribute('data-test-id','VIBE_PLAYERBAR_TRACK_NAME');bar.append(title);
  const play=new El('button','',box(1048,790,48,48));play.setAttribute('data-test-id','MY_VIBE_PAUSE_BUTTON');player.append(play);
  const artistClicks={count:0},playClicks={count:0};artistLink.addEventListener('click',()=>artistClicks.count++);play.addEventListener('click',()=>playClicks.count++);
  const refs=[shell,nav,wave,known,fallback,promo,artistLink,artist,player,slot,bar,title,play,...(!noCover?[album]:[])].map(el=>[el,el.parentElement]);
  const observers=[],listeners=[],timers=new Map(),timeouts=new Map(),created=[];let seq=0,settings={themeEnabled:enabled,stageMode:'cover',stageIntensity:78,stageParticles:false};
  doc.querySelectorAll=s=>root.querySelectorAll(s);doc.querySelector=s=>root.querySelector(s);doc.getElementById=id=>root.all().find(n=>n.id===id)||null;
  doc.createElement=tag=>{created.push(tag);const n=new El(tag);if(tag==='canvas')n.getContext=()=>({drawImage(){},getImageData(){return {data:Uint8ClampedArray.from([136,88,232,255,136,88,232,255])}}});return n};
  class ImageMock{constructor(){this.width=this.height=this.naturalWidth=this.naturalHeight=600}set src(v){this._src=v}get src(){return this._src}removeAttribute(k){if(k==='src')this._src=''}}
  const win=new Target(),m=new Target();m.matches=false;
  const navState={mediaSession:{metadata:noCover?null:{title:'Former track',artist:'Artist',artwork:[{src:PROMO,sizes:'800x800'}]}}};
  const chrome={storage:{local:{get:async()=>({...settings})},onChanged:{addListener:fn=>listeners.push(fn)}}};
  const ctx=vm.createContext({document:doc,window:win,navigator:navState,location:new URL('https://music.yandex.ru/home'),URL,Image:ImageMock,chrome,innerWidth:1440,innerHeight:900,
    getComputedStyle:(n,pseudo)=>pseudo?{content:'none',backgroundImage:'none',display:'inline',opacity:'1'}:n.computed,matchMedia:()=>m,MutationObserver:class{constructor(fn){observers.push(fn)}observe(){}disconnect(){}},
    setInterval:fn=>{timers.set(++seq,fn);return seq},clearInterval:id=>timers.delete(id),setTimeout:fn=>{timeouts.set(++seq,fn);return seq},clearTimeout:id=>timeouts.delete(id),
    FKStageVisual:{create:()=>({render(){},destroy(){}})}});
  vm.runInContext(source('theme.js'),ctx,{filename:'theme.js'});
  vm.runInContext(source('wave-decoration.js'),ctx,{filename:'wave-decoration.js'});
  vm.runInContext(source('native-visual.js'),ctx,{filename:'native-visual.js'});
  function tick(){for(const fn of [...observers])fn();for(const fn of [...timers.values()])fn()}
  function change(values){Object.assign(settings,values);const changes=Object.fromEntries(Object.entries(values).map(([k,v])=>[k,{newValue:v}]));for(const fn of listeners)fn(changes,'local');tick()}
  return {ctx,doc,root,body,shell,wave,nav,known,fallback,promo,artistLink,artist,player,slot,album,title,play,refs,artistClicks,playClicks,tick,change,created,navState};
}

test('direct native My Wave layout beats opaque promotional art; current track and hit targets remain native',async()=>{
  const f=fixture();await wait();f.tick();
  assert.equal(f.wave.getAttribute('data-fc-wave'),'on');
  assert.equal(f.shell.getAttribute('data-fc-wave-shell'),'on');
  assert.equal(f.root.style.getPropertyValue('--fc-cover'),`url("${LARGE}")`);
  assert.equal(f.ctx.FKThemeState.getCurrentTrack().img,f.album);
  for(const n of [f.known,f.fallback,f.promo])assert.equal(n.getAttribute('data-fc-wave-decoration'),'hidden');
  assert.equal(f.artistLink.getAttribute('data-fc-wave-decoration'),null);
  assert.equal(f.artist.getAttribute('data-fc-native-cover'),null);
  assert.equal(f.doc.getElementById('fc-atmosphere'),null);
  assert.equal(f.body.children.length,1);
  f.play.click();f.artistLink.click();assert.equal(f.playClicks.count,1);assert.equal(f.artistClicks.count,1);
  f.change({stageMode:'orbit'});
  assert.equal(f.artist.getAttribute('data-fc-native-cover'),null);
  assert.ok(f.refs.every(([n,parent])=>n.isConnected&&n.parentElement===parent));
  assert.equal(f.album.src,TRACK);
  f.change({themeEnabled:false});
  assert.equal(f.wave.getAttribute('data-fc-wave'),null);assert.equal(f.shell.getAttribute('data-fc-wave-shell'),null);
  for(const n of [f.known,f.fallback,f.promo])assert.equal(n.getAttribute('data-fc-wave-decoration'),null);
  assert.equal(f.root.style.getPropertyValue('--fc-cover'),'');
  assert.ok(f.refs.every(([n,parent])=>n.isConnected&&n.parentElement===parent));
});

test('known widget and renamed wave layouts retain direct backdrop when exact cover class is absent',async()=>{
  for(const rootClass of ['VibeWidget_root__variant','MainPage_vibeWidgetContainer__variant','VibeBlock_root__variant']){
    const f=fixture({rootClass,shellClass:'DefaultLayout_rootNewWave__real',coverClass:'NativeTrackImageContainer__real'});
    await wait();f.tick();
    assert.equal(f.wave.getAttribute('data-fc-wave'),'on',rootClass);
    assert.equal(f.shell.getAttribute('data-fc-wave-shell'),'on',rootClass);
    assert.match(f.root.style.getPropertyValue('--fc-cover'),/\/42\/track\//,rootClass);
    assert.equal(f.ctx.FKThemeState.getCurrentTrack().img,f.album,rootClass);
    assert.equal(f.doc.getElementById('fc-atmosphere'),null,rootClass);
  }
});

test('no track cover still marks native wave for neutral CSS rather than choosing an artist portrait',async()=>{
  const f=fixture({noCover:true});await wait();f.tick();
  assert.equal(f.wave.getAttribute('data-fc-wave'),'on');
  assert.equal(f.shell.getAttribute('data-fc-wave-shell'),'on');
  assert.equal(f.root.getAttribute('data-fc-has-cover'),null);
  assert.equal(f.root.style.getPropertyValue('--fc-cover'),'none');
  assert.equal(f.artistLink.getAttribute('data-fc-wave-decoration'),null);
  assert.equal(f.doc.getElementById('fc-atmosphere'),null);
  const css=source('theme.css'),deco=source('wave-decoration.css');
  assert.match(css,/data-fc-wave-shell/);
  assert.match(css,/data-fc-wave/);
  assert.match(deco,/data-fc-wave-decoration="hidden"/);
  assert.match(deco,/opacity\s*:\s*0\s*!important/);
});

test('new VIBE_ALBUM_COVER test id finds visible CSS artwork outside strict Wave root despite aria-hidden and stale metadata',async()=>{
  const f=fixture({outside:true,cssArtwork:true,ariaArt:true,exactCover:true,coverClass:'UnrecognizedNativeArtwork__real'});
  await wait();f.tick();
  assert.equal(f.wave.contains(f.album),false);assert.equal(f.shell.contains(f.album),true);
  assert.match(f.root.style.getPropertyValue('--fc-cover'),/\/42\/track\//);
  assert.doesNotMatch(f.root.style.getPropertyValue('--fc-cover'),/artist/);
  assert.equal(f.album.getAttribute('aria-hidden'),'true');
  assert.equal(f.album.computed.backgroundImage,`url("${TRACK}")`);
  assert.equal(f.artistLink.getAttribute('data-fc-wave-decoration'),null);
  assert.equal(f.doc.getElementById('fc-atmosphere'),null);
  assert.ok(f.refs.every(([n,parent])=>n.isConnected&&n.parentElement===parent));
});

test('same shell native next track CSS image-set without recognized artwork class replaces the old wallpaper',async()=>{
  const f=fixture({outside:true,cssArtwork:true,ariaArt:true,exactCover:'alias',coverClass:'UnrecognizedNativeArtwork__real'});
  await wait();f.tick();
  assert.match(f.root.style.getPropertyValue('--fc-cover'),/\/42\/track\//);
  const next='https://avatars.mds.yandex.net/get-music-content/84/next-track/100x100';
  const next2='https://avatars.mds.yandex.net/get-music-content/84/next-track/200x200';
  f.slot.removeAttribute('data-testid');
  f.album.computed.backgroundImage=`image-set(url("${next}") 1x, url("${next2}") 2x)`;
  f.title.textContent='Next track';
  f.tick();
  assert.match(f.root.style.getPropertyValue('--fc-cover'),/\/84\/next-track\//);
  assert.doesNotMatch(f.root.style.getPropertyValue('--fc-cover'),/\/42\/track\//);
  f.album.computed.backgroundImage='none';f.navState.mediaSession.metadata=null;
  f.tick();assert.equal(f.root.style.getPropertyValue('--fc-cover'),'none');
  f.change({themeEnabled:false});assert.equal(f.root.style.getPropertyValue('--fc-cover'),'');assert.equal(f.wave.getAttribute('data-fc-wave'),null);
});

test('visible same-origin Next/Image artwork in renamed aria-hidden native slot remains eligible',async()=>{
  const asset='https://music.yandex.ru/_next/image?url='+encodeURIComponent(TRACK)+'&w=128&q=75';
  const f=fixture({outside:true,ariaArt:true,exactCover:'alias',asset,coverClass:'UnknownSlot__real'});
  await wait();f.tick();
  const cover=f.root.style.getPropertyValue('--fc-cover');
  assert.ok(cover.includes('/_next/image')||cover.includes('/42/track/'),cover);
  assert.doesNotMatch(cover,/artist/);assert.equal(f.album.src,asset);
  assert.equal(f.artistLink.getAttribute('data-fc-wave-decoration'),null);
});


test('exact native MHTML album wrapper and music-avatars host: aria-hidden loaded IMAGE wins over stale artist art',async()=>{
  // Synthetic track ID and URL path on the exact native CDN and DOM classes
  // observed in the user-provided MHTML; no real user content is embedded.
  const actual='https://music-avatars.music.yandex.net/get-music-content/42/DemoAlbum/400x400';
  const f=fixture({outside:true,coverClass:'AlbumCover_root__hkDPz VibePage_albumCover__dHtVi',asset:actual});
  f.album.className='AlbumCover_cover__bif8b';
  f.album.naturalWidth=f.album.naturalHeight=400;
  f.album.setAttribute('aria-hidden','true');
  f.album.setAttribute('data-test-id','ENTITY_COVER_IMAGE');
  const container=new El('div','AlbumCover_coverContainer__NOd_o',f.slot.box);
  container.setAttribute('data-test-id','VIBE_ALBUM_COVER');
  const link=new El('a','AlbumCover_link__demo',f.slot.box);
  link.setAttribute('href','/album/42');f.slot.append(container);container.append(link);link.append(f.album);
  await wait();f.tick();
  assert.equal(f.root.style.getPropertyValue('--fc-cover'),`url("${actual}")`);
  assert.equal(f.ctx.FKThemeState.getCurrentTrack().img,f.album);
  assert.equal(f.album.parentElement,link);assert.equal(link.parentElement,container);
  assert.equal(container.parentElement,f.slot);
  assert.equal(f.album.getAttribute('aria-hidden'),'true');
});
