/* Native geometry remains unchanged: rounded corners are intentional local
   decoration, never a global blanket radius or clipping. Browser computed-style
   companion in fkcensor-v045-visual-qa verifies real nested MHTML class prefixes. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const src=name=>fs.readFileSync(path.join(__dirname,'../extension',name),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
const css=src('theme.css');
const rules=[...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
const rounded=rules.filter(([,selector,body])=>/\bborder-radius\s*:/.test(body));
test('rounding is scoped to specific native surfaces, cards and album art',()=>{
 for(const wanted of ['CommonLayout_desktopNavbarContainer__','Navbar_root__','DefaultLayout_navbar__','NavbarDesktop_root__','CommonLayout_content__','NavbarDesktopAnimatedDownloadBarEnlarged_root__','AlbumCover_cover__','FullscreenPlayerDesktopPoster_cover__']){
   assert.ok(rounded.some(([,s])=>s.includes(wanted)),`Missing explicit rounded selector ${wanted}`);
 }
 assert.ok(rounded.some(([,s])=>s.includes('EntityCard_root__')||s.includes('CardDesktop_root__')));
 for(const [,s,body] of rounded){
   assert.match(s.trim(),/^html\[data-fc-theme="on"\]/);
   assert.doesNotMatch(s,/(?:^|[\s,])\*(?:\s*|,|$)/, 'no universal rounding');
   assert.doesNotMatch(body,/(?:^|;)\s*(?:overflow(?:-[xy])?|clip-path|position|width|height|min-width|min-height|max-width|max-height|display|transform|scale|margin(?:-\w+)?|padding(?:-\w+)?|z-index|pointer-events|opacity)\s*:/, 'rounding must not alter layout, clip descendants or intercept interaction');
 }
});
test('native lyric fading uses a transparent native mask instead of colored overlays',()=>{
 const fades=rules.filter(([,s])=>s.includes('SyncLyrics_content__')&&/::(?:before|after)/.test(s));
 assert.ok(fades.length>=1);
 for(const [,s,d] of fades){
  assert.match(s,/data-fc-fullscreen="on"/);assert.match(s,/data-fc-has-cover="on"/);
  assert.match(d,/background(?:-color)?\s*:\s*(?:transparent|none)/);
  assert.doesNotMatch(d,/\b(?:linear-gradient|rgba?\()\b/);
 }
 assert.ok(rules.some(([,s,d])=>s.includes('SyncLyricsScroller_root__')&&d.includes('mask-image')&&d.includes('linear-gradient')));
});
test('orbit remains a true circle and retains its local spectral canvas',()=>{
 const native=src('native-visual.css'),renderer=src('native-visual.js');
 assert.match(native,/data-fc-stage-mode="orbit"[^{}]*data-fc-native-cover[^{}]*\{[^}]*border-radius\s*:\s*50%\s*!important/);
 assert.match(native,/data-fc-owned="native-spectrum"/);
 assert.match(renderer,/FKStageVisual\.create\(canvas\)/);
 assert.ok(rounded.some(([,s])=>s.includes('AlbumCover_cover__')&&s.includes('orbit')) || !rounded.some(([,s,d])=>s.includes('AlbumCover_cover__')&&d.includes('!important')), 'new rounding must leave orbit specificity intact');
});
