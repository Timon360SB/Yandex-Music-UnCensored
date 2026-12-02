const {test}=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{execFileSync}=require('node:child_process');
let chromium;try{chromium=require('playwright').chromium}catch{}
const executable=[process.env.CHROMIUM_PATH,chromium?.executablePath(),'/usr/lib/chromium/chromium'].find(p=>p&&fs.existsSync(p));
test('real Chromium MV3 install, popup, exact-ID native patch, batch, fallback, toggle', {timeout:60000,skip:!executable?'Chromium executable unavailable':false},async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fk-browser-')), ext=path.join(tmp,'extension');
 fs.cpSync(path.join(__dirname,'../extension'),ext,{recursive:true});
 // Network fixture: only in temporary test copy. Audio is a generated sine, never a copyrighted track.
 const audio=execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','sine=frequency=440:duration=1','-f','mp3','pipe:1']).toString('base64');
 const fixture="globalThis.fetch=async (url)=>{const u=String(url);const body=u.endsWith('list.json')?JSON.stringify({tracks:{42:'https://raw.githubusercontent.com/Hazzz895/FckCensorData/main/tracks/42',43:'https://raw.githubusercontent.com/Hazzz895/FckCensorData/main/tracks/43'}}):u.endsWith('/42')?Uint8Array.from(atob("+JSON.stringify(audio)+"),c=>c.charCodeAt(0)):'<html>bad format</html>';const r=new Response(body,{status:200});Object.defineProperty(r,'url',{value:u});return r};\n";
 fs.writeFileSync(path.join(ext,'worker.js'),fixture+fs.readFileSync(path.join(ext,'worker.js'),'utf8'));
 let context;
 try{
  context=await chromium.launchPersistentContext(path.join(tmp,'profile'),{executablePath:executable,headless:true,ignoreDefaultArgs:['--disable-extensions'],args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext,'--disable-dev-shm-usage']});
  let worker=context.serviceWorkers()[0];if(!worker)worker=await context.waitForEvent('serviceworker',{timeout:15000});
  const extId=new URL(worker.url()).host;
  const popup=await context.newPage();await popup.goto('chrome-extension://'+extId+'/popup.html');
  await popup.waitForFunction(()=>document.querySelector('#state').textContent==='Выключено');
  await popup.locator('#enabled').check();
  await popup.waitForFunction(()=>document.querySelector('#count').textContent==='2');
  const page=await context.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await context.route('https://music.yandex.ru/**',route=>route.fulfill({contentType:'text/html',body:`<!doctype html><meta charset="utf-8"><script>
     class FileResource{async getFileInfo({trackId}){if(trackId==='50')throw Error('native unavailable');return {responseTime:12,fileInfo:{trackId,codec:'aac',transport:'encraw',urls:['https://native.invalid/'+trackId],key:'native_key'}}}async getFileInfoBatch({trackIds}){return {fileInfos:trackIds.map(trackId=>({trackId,codec:'aac',urls:['https://native.invalid/'+trackId]})),flag:true}}}
     const r=(key)=>({FileResource});r.m={12:function(){return 'get-file-info'}};
     const q=[];q.push=function(item){item[2](r);return 1};window.webpackChunk_N_E=q;window.resource=new FileResource();
  </script>`}));
  await page.goto('https://music.yandex.ru/');
  await page.waitForFunction(()=>window.__fkBrowserStatus?.().hooked===1,{},{timeout:20000});
  const a=await page.evaluate(()=>resource.getFileInfo({trackId:'42'}));
  assert.equal(a.fileInfo.transport,'raw');assert.ok(a.fileInfo.url.startsWith('blob:'));assert.equal(a.fileInfo.key,undefined);
  const duration=await page.evaluate(url=>new Promise((resolve,reject)=>{let audio=new Audio();audio.addEventListener('loadedmetadata',()=>resolve(audio.duration),{once:true});audio.addEventListener('error',()=>reject(Error('audio decode failed')),{once:true});audio.src=url}),a.fileInfo.url);
  assert.ok(duration>=0.9&&duration<=1.2);
  const b=await page.evaluate(()=>resource.getFileInfo({trackId:'43'}));assert.equal(b.fileInfo.transport,'encraw');
  const c=await page.evaluate(()=>resource.getFileInfo({trackId:'99'}));assert.equal(c.fileInfo.transport,'encraw');
  await assert.rejects(page.evaluate(()=>resource.getFileInfo({trackId:'50'})),/native unavailable/);
  const d=await page.evaluate(()=>resource.getFileInfoBatch({trackIds:['42','99','43']}));assert.equal(d.fileInfos[0].transport,'raw');assert.equal(d.fileInfos[1].codec,'aac');assert.equal(d.fileInfos[2].codec,'aac');assert.equal(d.flag,true);
  await popup.locator('#enabled').uncheck();
  await page.waitForFunction(()=>window.__fkBrowserStatus?.().enabled===false);
  const f=await page.evaluate(()=>resource.getFileInfo({trackId:'42'}));assert.equal(f.fileInfo.transport,'encraw');
  assert.deepEqual(errors,[]);
 }finally{if(context)await context.close();fs.rmSync(tmp,{recursive:true,force:true})}
});
