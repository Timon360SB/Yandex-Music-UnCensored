const {test}=require('node:test');
const assert=require('node:assert/strict');
const C=require('../extension/core.js');
const BASE='https://raw.githubusercontent.com/Iakovyt/Yandex-Music-UnCensored-Data/refs/heads/main/';
function makeIndex(){
  return {
    project:'Yandex-Music-UnCensored-Data',schemaVersion:1,version:'0.2.0',
    counts:{unique:3,overlap:1,local_synthetic:1,yandex_candidates:2,unverified:3},
    sources:[
      {key:'legacy',repository:'https://github.com/Hazzz895/FckCensorData',count:2},
      {key:'v2',repository:'https://github.com/fcensor-data/FkCensorData',count:2}
    ],
    tracks:[
      {id:'42',kind:'yandex_candidate',sources:['legacy','v2'],status:'pending_review'},
      {id:'43',kind:'yandex_candidate',sources:['legacy'],status:'pending_review'},
      {id:'600000000000001',kind:'local_synthetic',sources:['v2'],status:'pending_review'}
    ]
  };
}
function makeCatalog(){
  return {schemaVersion:1,version:'0.2.0',count:1,tracks:[{
    id:'42',title:'Licensed track',artists:'Artist',durationMs:120000,
    status:'verified',url:BASE+'tracks/42.mp3',
    provenance:{basis:'artist_permission',evidenceUrl:'https://example.org/licensing',verifiedAt:'2024-01-01'}
  }]};
}
test('exact own-repository URLs are allowed; JSON metadata is never treated as audio',()=>{
  for(const name of ['index.json','catalog.json']){
    assert.equal(C.allowedUrl(BASE+name),BASE+name);
    assert.equal(C.audioUrl(BASE+name),false);
  }
  for(const path of ['tracks/42','tracks/42.mp3']){
    assert.equal(C.allowedUrl(BASE+path),BASE+path);
    assert.equal(C.audioUrl(BASE+path),true);
  }
  for(const value of [
    BASE+'README.md',BASE+'data/approved.json',BASE+'index.json?q=1',BASE+'index.json#fragment',
    BASE+'tracks/42.mp3?q=1',BASE+'tracks/42.mp3#fragment',BASE+'tracks/42.mp3?',
    BASE+'tracks/42.mp3#',BASE+'other/../tracks/42',BASE+'tracks/%34%32',BASE+'tracks/42.mp3\n',
    BASE.replace('/refs/heads/main/','/main/')+'tracks/42',
    BASE.replace('raw.githubusercontent.com','evil.example')+'tracks/42',
    BASE.replace('https://','http://')+'tracks/42',
    BASE.replace('raw.githubusercontent.com','x@raw.githubusercontent.com')+'tracks/42',
    BASE.replace('raw.githubusercontent.com','raw.githubusercontent.com:443')+'tracks/42',
    BASE.replace('Yandex-Music-UnCensored-Data','OtherData')+'tracks/42'
  ]){
    assert.equal(C.allowedUrl(value),null,value);
    assert.equal(C.audioUrl(value),false,value);
  }
});
test('project index validates schema and keeps candidate IDs separate from approved audio',()=>{
  const parsed=C.projectIndex(makeIndex());
  assert.equal(parsed.version,'0.2.0');
  assert.equal(parsed.count,3);
  assert.equal(parsed.localCount,1);
  assert.deepEqual([...parsed.ids],['42','43','600000000000001']);
  assert.ok(parsed.ids instanceof Set);
  assert.equal(C.projectCatalog({schemaVersion:1,version:'0.2.0',count:0,tracks:[]}).size,0);
});
test('malformed project index is rejected as a whole',()=>{
  for(const corrupt of [
    m=>m.project='Other',
    m=>m.schemaVersion=2,
    m=>m.version='0.02.0',
    m=>m.counts.unique++,
    m=>m.counts.unverified--,
    m=>m.counts.overlap--,
    m=>m.counts.local_synthetic--,
    m=>m.sources[0].count--,
    m=>m.sources[0].repository='https://evil.example/another',
    m=>m.sources[1].key='legacy',
    m=>m.tracks[0].id=42,
    m=>m.tracks[0].id='42:43',
    m=>m.tracks[0].id='42\n',
    m=>m.tracks[0].id='600000000000002',
    m=>m.tracks[0].sources=['legacy','legacy'],
    m=>m.tracks[0].sources=['evil'],
    m=>m.tracks[0].sources=[],
    m=>m.tracks[0].status='verified',
    m=>m.tracks[0].url=BASE+'tracks/42',
    m=>m.tracks[1].id='42',
    m=>m.tracks=Array(30001).fill(m.tracks[0])
  ]){
    const value=makeIndex();corrupt(value);
    assert.throws(()=>C.projectIndex(value),Error);
  }
  for(const value of [null,[],{}, {schemaVersion:1}])assert.throws(()=>C.projectIndex(value),Error);
  const empty=makeIndex();empty.tracks=[];for(const k of Object.keys(empty.counts))empty.counts[k]=0;for(const s of empty.sources)s.count=0;
  assert.throws(()=>C.projectIndex(empty),Error,'a valid index must contain both nonempty source snapshots');
});
test('approved catalog validates trusted metadata, right-to-distribute evidence and same-ID URL',()=>{
  const result=C.projectCatalog(makeCatalog());
  assert.equal(result.size,1);
  assert.deepEqual(result.get('42'),{
    id:'42',title:'Licensed track',artists:'Artist',durationMs:120000,
    url:BASE+'tracks/42.mp3',synthetic:false
  });
  const unextended=makeCatalog();unextended.tracks[0].url=BASE+'tracks/42';
  assert.equal(C.projectCatalog(unextended).get('42').url,BASE+'tracks/42');
});
test('project catalog refuses unverified or malformed rows atomically',()=>{
  for(const corrupt of [
    m=>m.schemaVersion=2,
    m=>m.version='dev',
    m=>m.count=0,
    m=>m.tracks[0].id=42,
    m=>m.tracks[0].title=' ',
    m=>m.tracks[0].artists=['Artist'],
    m=>m.tracks[0].durationMs=0,
    m=>m.tracks[0].durationMs='120000',
    m=>m.tracks[0].status='pending_review',
    m=>delete m.tracks[0].provenance,
    m=>m.tracks[0].provenance.basis='unknown',
    m=>m.tracks[0].provenance.evidenceUrl='http://example.org/licensing',
    m=>m.tracks[0].provenance.evidenceUrl='https://127.0.0.1/a',
    m=>m.tracks[0].provenance.evidenceUrl='https://user@example.com/a',
    m=>m.tracks[0].provenance.evidenceUrl='https://example.com:443/a',
    m=>m.tracks[0].provenance.evidenceUrl='https://example.com/a?q=1',
    m=>m.tracks[0].provenance.verifiedAt='2024-02-31',
    m=>m.tracks[0].provenance.verifiedAt='9999-12-31',
    m=>m.tracks[0].url=BASE+'tracks/43.mp3',
    m=>m.tracks[0].url=BASE+'tracks/42.flac',
    m=>m.tracks[0].url='https://raw.githubusercontent.com/fcensor-data/FkCensorData_01/refs/heads/main/tracks/42',
    m=>m.tracks[0].url='https://evil.example/tracks/42.mp3',
    m=>m.tracks[0].url=BASE+'tracks/42.mp3?x=1',
    m=>{m.tracks.push({...m.tracks[0]});m.count=2;},
    m=>m.tracks=Array(30001).fill(m.tracks[0])
  ]){
    const value=makeCatalog();corrupt(value);
    assert.throws(()=>C.projectCatalog(value),Error);
  }
});
test('old source parsers cannot use own audio URL to bypass verification',()=>{
  assert.equal(C.catalog({tracks:{42:BASE+'tracks/42.mp3'}}).size,0);
  assert.equal(C.v2Catalog({sources:[{tracksStorages:[{urlTemplate:BASE+'tracks/%%.mp3',trackIds:['42']}]}]}).size,0);
});
