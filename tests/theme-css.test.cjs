const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const css=fs.readFileSync(path.join(__dirname,'../extension/theme.css'),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
test('visual theme is feature-gated and does not import network resources',()=>{
  assert.doesNotMatch(css,/@import\b/i);
  assert.doesNotMatch(css,/(?:https?:\/\/|url\s*\(\s*["']?\/\/)/i);
  const rules=[...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  assert.ok(rules.length>=3);
  for(const [,selector] of rules){
    const s=selector.trim();
    if(/^(?:from|to|\d+%)\b/.test(s)||s.startsWith('@'))continue;
    for(const part of s.split(/,(?![^()]*\))/))assert.match(part.trim(),/^html\[data-fc-theme=(?:"on"|'on'|on)\]/,`unscoped selector: ${part}`);
  }
  assert.match(css,/--fc-cover/);
  assert.match(css,/--fc-accent/);
});
test('theme respects reduced motion and does not hide native controls',()=>{
  assert.match(css,/prefers-reduced-motion\s*:\s*reduce/);
  assert.doesNotMatch(css,/\bdisplay\s*:\s*none\b/i);
  assert.doesNotMatch(css,/\bvisibility\s*:\s*hidden\b/i);
  for(const [,selector,declarations] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)){
    if(/pointer-events\s*:\s*none/i.test(declarations))assert.match(selector,/#fc-atmosphere|::before|::after/);
  }
});


test('My Wave paints the actual native shell, including neutral fallback without artwork',()=>{
 const rules=[...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([,selector])=>selector.includes('data-fc-wave'));
 const neutral=rules.find(([,selector,decl])=>selector.includes('data-fc-wave-shell="on"')&&decl.includes('#10141a')&&decl.includes('background-image'));
 assert.ok(neutral);assert.doesNotMatch(neutral[1],/data-fc-has-cover/);assert.match(neutral[2],/#232a31/);
 const art=rules.find(([,selector,decl])=>/background-image\s*:\s*var\(--fc-wave-scrim\)/.test(decl));assert.ok(art);assert.match(art[1],/data-fc-has-cover="on"/);assert.match(art[2],/var\(--fc-cover, none\)/);
 const stops=rules.find(([,selector,decl])=>decl.includes('--vibe-gradient-stop-0'));assert.ok(stops);assert.doesNotMatch(stops[1],/data-fc-has-cover/);assert.match(stops[2],/--vibe-gradient-stop-20: transparent/);
 const nested=rules.find(([,selector,decl])=>selector.includes('data-fc-wave="on"')&&/background-image\s*:\s*none\s*!important/.test(decl));assert.ok(nested);assert.doesNotMatch(nested[1],/data-fc-has-cover/);
 for(const [,selector,decl] of rules){if(selector.includes('data-fc-art-blur="on"')&&selector.includes('::before'))continue;assert.doesNotMatch(decl,/(?:^|;)\s*(position|display|transform|z-index|pointer-events|width|height|inset|opacity)\s*:/,`native geometry changed: ${selector}`)}
 assert.doesNotMatch(css,/VibePage_artistCover__|VibeArtistCover_root__/);
});

test('native fullscreen root gets direct artwork background, without a new or repositioned player',()=>{
 const rules=[...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([,selector])=>selector.includes('data-fc-fullscreen'));
 const backdrop=rules.find(([,selector,declarations])=>/background-image\s*:\s*var\(--fc-fullscreen-scrim\)/.test(declarations));assert.ok(backdrop);assert.match(backdrop[1],/data-fc-has-cover="on"/);assert.match(backdrop[2],/var\(--fc-cover, none\)/);
 for(const [,selector,declarations] of rules){if(selector.includes('data-fc-art-blur="on"')&&selector.includes('::before'))continue;assert.doesNotMatch(declarations,/(?:^|;)\s*(position|display|transform|z-index|pointer-events|width|height|inset|opacity)\s*:/,`native geometry changed: ${selector}`)}
 const lyrics=rules.filter(([,selector])=>selector.includes('SyncLyrics'));assert.ok(lyrics.length>=3);assert.ok(lyrics.some(([,selector])=>selector.includes('SyncLyricsScroller_line_active__')));
 assert.doesNotMatch(css,/data-fc-fullscreen(?![^{}]*data-fc-art-blur)[^{}]*::(?:before|after)\s*\{[^{}]*content\s*:/);
});

test('guarded blur is only a clipped, noninteractive wallpaper behind native content; direct fallback remains',()=>{
 const rules=[...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([,s,d])=>s.includes('data-fc-art-blur="on"')&&s.includes('::before'));
 const backgrounds=rules.filter(([,s,d])=>d.includes('background-image'));assert.equal(backgrounds.length,2);
 for(const [,s,d] of backgrounds){assert.match(s,/data-fc-has-cover="on"/);assert.match(d,/position:\s*absolute/);assert.match(d,/z-index:\s*-1/);assert.match(d,/pointer-events:\s*none/);assert.match(d,/clip-path:\s*inset\(0\)/);assert.match(d,/filter:\s*var\(--fc-art-wallpaper-filter\)/);assert.match(d,/var\(--fc-cover, none\)/)}
 const fixed=rules.filter(([,s,d])=>d.includes('position: fixed'));assert.equal(fixed.length,2);assert.ok(fixed.every(([,s])=>s.includes('data-fc-art-blur-position="fixed"')));
 assert.match(css,/--fc-art-wallpaper-filter:\s*blur\(23px\)/);
});
