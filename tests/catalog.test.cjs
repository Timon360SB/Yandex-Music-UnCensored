const {test}=require('node:test');const assert=require('node:assert/strict');const C=require('../extension/core.js');
const template='raw.githubusercontent.com/fcensor-data/FkCensorData_01/refs/heads/main/tracks/%%';
const v2={sources:[{tracks:{'600000001000001':{title:'Отель Кооператор',artists:[{name:'Валентин Стрыкало'}]},'42':{title:'Оригинальная песня',artists:[{name:'Ёлка'}]}},tracksStorages:[{urlTemplate:template,trackIds:[{id:'600000001000001',durationMs:210000},42],tracks:{43:42}},{urlTemplate:'evil.example/%%',trackIds:[44]}]}]};
test('v2 handles real and synthetic exact IDs, aliases, metadata, and rejects other hosts',()=>{const map=C.v2Catalog(v2);assert.equal(map.size,3);assert.equal(map.get('600000001000001').title,'Отель Кооператор');assert.equal(map.get('600000001000001').durationMs,210000);assert.equal(map.get('600000001000001').synthetic,true);assert.equal(map.get('42').artists,'Ёлка');assert.equal(map.get('43').url,'https://'+template.replace('%%','42'));assert.equal(map.has('44'),false)});
test('catalog Markdown supplies track names and artists using exact numeric link',()=>{const md='| <img src="x"> | [Трэп хата](https://music.yandex.ru/track/42) | [Yanix](https://music.yandex.ru/artist/1), [ATL](https://music.yandex.ru/artist/2) |\n| | [Неправильный](https://evil.example/track/43) | |';const out=C.markdownNames(md);assert.equal(out.size,1);assert.deepEqual(out.get('42'),{title:'Трэп хата',artists:'Yanix, ATL'})});
test('search finds deleted synthetic tracks irrespective of case, punctuation, and yo',()=>{const map=C.v2Catalog(v2);const list=C.searchIndex([...map.values()],'СТРЫКАЛО отель');assert.equal(list[0].id,'600000001000001');assert.equal(C.searchIndex([...map.values()],'елка песня')[0].id,'42');assert.equal(C.searchIndex([...map.values()],'999999').length,0)});
test('merge prefers corrected explicit title and uses matching README for other tracks',()=>{const records=C.mergeCatalog(new Map([['42','https://raw.githubusercontent.com/Hazzz895/FckCensorData/main/tracks/42'],['88','https://raw.githubusercontent.com/Hazzz895/FckCensorData/main/tracks/88']]),C.v2Catalog(v2),new Map([['42',{title:'Неточное название',artists:'Ёлка'}],['88',{title:'Из README',artists:'Автор'}]]));assert.equal(records.get('42').title,'Оригинальная песня');assert.equal(records.get('88').title,'Из README');assert.equal(records.get('600000001000001').synthetic,true);assert.equal(C.searchIndex([...records.values()],'из readme')[0].id,'88')});
test('URL allowlist accepts only trusted repo paths, and audio URLs cannot point at arbitrary files',()=>{assert.equal(C.audioUrl('https://raw.githubusercontent.com/fcensor-data/FkCensorData_17/refs/heads/main/tracks/123'),true);assert.equal(C.audioUrl('https://raw.githubusercontent.com/fcensor-data/FkCensorData_18/refs/heads/main/evil.txt'),false);assert.equal(C.audioUrl('https://raw.githubusercontent.com/other/project/main/tracks/123'),false);assert.equal(C.audioUrl('https://raw.githubusercontent.com/Hazzz895/FckCensorData/main/list.json'),false)});
test('new numbered catalog shards are recognized without broadening the allowed host or audio path',()=>{
 const make=(n,org='fcensor-data',path='tracks/123')=>`https://raw.githubusercontent.com/${org}/FkCensorData_${n}/refs/heads/main/${path}`;
 for(const n of ['18','19','99'])assert.equal(C.audioUrl(make(n)),true,n);
 for(const n of ['00','1','100'])assert.equal(C.audioUrl(make(n)),false,n);
 assert.equal(C.audioUrl(make('18','other')),false);
 assert.equal(C.audioUrl(make('18','fcensor-data','elsewhere/123')),false);
 assert.equal(C.audioUrl(make('18')+'?q=1'),false);
 const map=C.v2Catalog({sources:[{tracksStorages:[{urlTemplate:make('18').replace('123','%%'),trackIds:[123]}]}]});
 assert.equal(map.get('123')?.url,make('18'));
});
test('supplementary records preserve upstream priority, only accept trusted exact IDs and reject arbitrary paths',()=>{
 const make=(repo,track)=>'https://raw.githubusercontent.com/'+repo+'/refs/heads/main/tracks/'+track;
 const records=C.supplementalCatalog([
  {repo:'seuyh/FckCensorDataAdditional',id:'77226183',title:'Тест'},
  {repo:'other/FckCensorData',id:'102'},
  {repo:'kotzillac/FckCensorData',id:'144998587'},
  {repo:'seuyh/FckCensorDataAdditional',id:'77226183/../x'},
  {repo:'seuyh/FckCensorDataAdditional',id:'77226183:1'}
 ]);
 assert.equal(records.size,2);
 assert.equal(records.get('77226183').url,make('seuyh/FckCensorDataAdditional','77226183'));
 assert.equal(records.get('77226183').title,'Тест');
 assert.equal(C.audioUrl(make('other/FckCensorData','123')),false);
 assert.equal(C.allowedUrl('https://raw.githubusercontent.com/seuyh/FckCensorDataAdditional/main/list.json'),null);
 assert.equal(C.audioUrl(make('seuyh/FckCensorDataAdditional','77226183')+'?x=1'),false);
 assert.equal(C.audioUrl(make('seuyh/FckCensorDataAdditional','77226183')+'x'),false);
 const legacy=new Map([['77226183','https://raw.githubusercontent.com/Hazzz895/FckCensorData/main/tracks/77226183']]);
 const merged=C.mergeCatalog(legacy,new Map(),new Map(),records);
 assert.equal(merged.size,2);
 assert.equal(merged.get('77226183').url,legacy.get('77226183'));
 assert.equal(merged.get('144998587').url,make('kotzillac/FckCensorData','144998587'));
});
