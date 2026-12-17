import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {openDisk,readAll,commit} from './disk.mjs';
import {imported,uid,note,sample,content,para,readable} from './model.mjs';
test('save, reopen, search, trash, restore and delete',async()=>{
 const name=uid();let db=await openDisk(name);
 const n=note('','Test',content(para('寫筆記 in English')));
 await commit(db,[n]);db.close();db=await openDisk(name);
 let row=(await readAll(db)).find(v=>v.id===n.id);
 assert.ok(readable(row.body).includes('寫筆記'));
 for(const trash of [true,false]){
   await commit(db,[{...row,trash}]);row=(await readAll(db)).find(v=>v.id===n.id);assert.equal(row.trash,trash);
 }
 await commit(db,[{...row,remove:true}]);assert.equal((await readAll(db)).find(v=>v.id===n.id),undefined);db.close();
});
test('recover simultaneous edits',async()=>{
 const db=await openDisk(uid());const n=note('','One');await commit(db,[n]);
 const clash=await commit(db,[{...n,title:'Two'}]);assert.ok(clash[0].conflict);
 const rows=await readAll(db);assert.ok(rows.some(x=>x.title==='One'));assert.ok(rows.some(x=>x.title==='Two (recovered)'));db.close()
});
test('backup preserves images, titles and folder relationships without reusing IDs',()=>{
 const items=sample();const copies=imported({format:'pocket-notes-1',items});
 assert.equal(copies.length,items.length);
 const n=copies.find(i=>i.title==='Weekend at the lake');assert.equal(n.body.content[0].attrs.src,'lake.webp');
 assert.equal(copies.find(f=>f.id===n.folder).title,'Travel');assert.ok(copies.every(c=>!items.some(i=>i.id===c.id)));
});
test('external image URLs in imported files are removed',()=>{
 const n=note('','Example',content({type:'image',attrs:{src:'https://example.test/track'}}));
 assert.equal(imported({format:1,items:[n]})[0].body.content[0].type,'paragraph');
});

import {lineTitle,firstLine,hasContent,matchesView,MAX_IMAGE,MiB,storageMessage,backupData} from './simple.mjs';
test('the first line supplies an optional title without changing the note',()=>{
 const d=note();
 assert.equal(hasContent(d),false);
 d.body=content(para('   '),para('行山路線'),para('Pack lunch'));
 assert.ok(hasContent(d));
 assert.equal(lineTitle(d),'行山路線');assert.equal(firstLine(d),'Pack lunch');
 assert.equal(d.title,'');
 d.title='Weekend';assert.equal(lineTitle(d),'Weekend');assert.equal(firstLine(d),'行山路線 Pack lunch');
 d.title='';d.body=content({type:'paragraph',content:[{type:'text',text:'Tea'},{type:'hardBreak'},{type:'text',text:'Bread'}]});
 assert.equal(lineTitle(d),'Tea');assert.equal(firstLine(d),'Bread');
 d.body=content({type:'image',attrs:{src:'lake.webp'}});assert.ok(hasContent(d));assert.equal(lineTitle(d),'Photo note');
});
test('empty titles, whitespace and empty formatting are not meaningful drafts',()=>{
 assert.equal(hasContent(note('','  ',content(para(' ')))),false);
 assert.equal(hasContent(note('','',content({type:'heading',content:[]}))),false);
 assert.equal(hasContent(note('','An idea')),true);
});
test('examples stay accessible separately and edited notes remain in backups',()=>{
 const rows=sample(),example=rows.find(n=>n.kind==='note');
 assert.ok(matchesView(example,'examples'));
 for(const scope of ['all','star',example.folder,'#'+example.tags[0]])assert.equal(matchesView(example,scope),false);
 const edited={...example,example:false,title:'Edited example'};
 const archived={...note('','Archive me'),archive:true},trash={...note('','Trashed'),trash:true};
 assert.ok(matchesView(edited,'all')&&matchesView(edited,'star')&&matchesView(edited,edited.folder));
 assert.ok(matchesView(archived,'archive')&&!matchesView(archived,'all'));
 assert.ok(matchesView(trash,'trash')&&!matchesView(trash,'all'));
 const saved=imported(backupData([...rows.filter(r=>r!==example),edited,archived,trash]));
 assert.deepEqual(saved.filter(i=>i.kind==='note').map(i=>i.title),['Edited example','Archive me','Trashed']);
 assert.equal(saved.find(i=>i.id===saved.find(j=>j.title==='Edited example').folder).title,'Travel');
});
test('quota estimates are labeled and degrade gracefully when unavailable',()=>{
 assert.equal(MAX_IMAGE,10485760);
 assert.match(storageMessage({usage:MiB,quota:1024*MiB}),/1 MB used of an estimated 1 GB/);
 assert.match(storageMessage({usage:98,quota:100}),/running low/);
 for(const val of [undefined,{}, {usage:2,quota:0}])assert.match(storageMessage(val),/not provided/);
});

import {mergeDisk} from './disk.mjs';
import {exchange,validateSnapshot,filename} from './sync.mjs';
import {webDrive,Reconnect,desktopDrive} from './drive.mjs';
function fakeDrive(){
 const files=new Map();let writes=0;
 return {
  files,get writes(){return writes},
  list:async()=>Array.from(files.values(),v=>v.file),
  read:async f=>JSON.parse(files.get(f.id).data),
  write:async(name,data)=>{
   const file={id:name,name,version:String(++writes)};
   files.set(name,{file,data});return file;
  }
 };
}
async function device(io){
 const db=await openDisk(uid()),cache=new Map();
 return {
  db,cache,sync:()=>exchange({merge:data=>mergeDisk(db,data)},io,cache),
  rows:async()=>(await readAll(db)).filter(n=>n.kind==='note'&&!n.example),
  save:async row=>{const [res]=await commit(db,[row]);assert.ok(!res.conflict);return res.saved}
 };
}
test('two devices sync a bilingual note with an image, tags, folder, and archive and trash state',async()=>{
 const io=fakeDrive(),a=await device(io),b=await device(io);
 const item=note('starter-0','測試',content(para('Hello'),{type:'image',attrs:{src:'data:image/png;base64,QQ==',alt:'A'}}));item.tags=['test'];
 await a.save(item);await a.sync();await b.sync();await a.sync();await b.sync();
 const [copy]=await b.rows();
 assert.equal(copy.title,item.title);assert.deepEqual(copy.body,item.body);assert.deepEqual(copy.tags,item.tags);
 assert.equal((await readAll(b.db)).filter(n=>n.kind==='folder').length,4);
 assert.equal(copy.folder,'starter-0');
 for(const field of ['archive','trash']){
  const n=(await b.rows())[0];await b.save({...n,[field]:true});await b.sync();await a.sync();assert.equal((await a.rows())[0][field],true);
 }
 await a.save({...((await a.rows())[0]),remove:true});await a.sync();await b.sync();
 assert.equal((await b.rows()).length,0);await a.sync();await b.sync();
 const writes=io.writes;
 await a.sync();await b.sync();assert.equal(io.writes,writes,'no redundant updates');
 assert.ok([...io.files.values()].every(v=>!v.data.includes('Weekend at the lake')&&!v.data.includes('測試')));
});
test('editing offline on both devices preserves both versions and converges',async()=>{
 const io=fakeDrive(),a=await device(io),b=await device(io);
 await a.save(note('','Base'));await a.sync();await b.sync();await a.sync();
 await a.save({...((await a.rows())[0]),title:'Phone'});await b.save({...((await b.rows())[0]),title:'Desktop'});
 await Promise.all([a.sync(),b.sync()]);
 for(let i=0;i<3;i++){await a.sync();await b.sync()}
 const names=async d=>(await d.rows()).map(n=>n.title.replace(' (recovered)','')).sort();
 assert.deepEqual(await names(a),['Desktop','Phone']);assert.deepEqual(await names(b),await names(a));
 assert.equal((await a.rows()).filter(n=>n.title.endsWith('(recovered)')).length,1);
});
test('offline edit concurrent with deletion survives in a recovered copy',async()=>{
 const io=fakeDrive(),a=await device(io),b=await device(io);
 await a.save(note('','Base'));await a.sync();await b.sync();
 await a.save({...((await a.rows())[0]),remove:true});await b.save({...((await b.rows())[0]),title:'Another edit'});
 await a.sync();await b.sync();await a.sync();
 assert.equal((await a.rows())[0].title,'Another edit (recovered)');assert.equal((await b.rows()).length,1);
});
test('an interrupted upload retries without losing the saved note',async()=>{
 const io=fakeDrive(),a=await device(io);await a.save(note('','Still here'));
 const write=io.write;io.write=async()=>{throw Error('offline')};
 await assert.rejects(a.sync(),/offline/);assert.equal((await a.rows())[0].title,'Still here');
 io.write=write;await a.sync();const b=await device(io);await b.sync();assert.equal((await b.rows())[0].title,'Still here');
});
test('bad cloud records cannot change the notebook or cause writes',async()=>{
 const io=fakeDrive(),a=await device(io);await a.save(note('','Original'));const deviceId=uid();
 await io.write(filename(deviceId),JSON.stringify({format:'pocket-drive-1',device:deviceId,seq:1,items:[{id:'<html>',kind:'note'}]}));
 await assert.rejects(a.sync(),/invalid/);assert.equal(io.writes,1);assert.equal((await a.rows())[0].title,'Original');
 assert.throws(()=>validateSnapshot({device:deviceId,items:[]}));
});
test('Google client uses isolated app storage, handles pagination, and never forwards tokens to a different host',async()=>{
 const calls=[];let malicious=false;
 const send=async(url,params)=>{
  const u=new URL(url);calls.push([u,params]);
  assert.equal(u.origin,'https://www.googleapis.com');assert.equal(params.headers.Authorization,'Bearer mock');
  if(u.searchParams.get('alt')==='media')return new Response('{}');
  if(u.pathname.endsWith('/about'))return Response.json({user:{emailAddress:'Test@example.com'}});
  if(params.method==='PUT')return Response.json({id:'record',version:'8',name:'test'});
  if(params.method==='POST'||params.method==='PATCH')return new Response('',{headers:{Location:malicious?'https://example.test/unexpected':'https://www.googleapis.com/upload/drive/v3/files?upload_id=test'}});
  assert.equal(u.searchParams.get('spaces'),'appDataFolder');
  return Response.json(u.searchParams.has('pageToken')?{files:[]}:{files:[],nextPageToken:'next'});
 };
 const io=webDrive('mock',3600,send);
 assert.equal((await io.identity()).email,'test@example.com');await io.list();assert.equal(calls.length,3);
 const f=await io.write('test','{}');
 assert.equal(JSON.parse(calls[3][1].body).parents[0],'appDataFolder');assert.equal(f.version,'8');
 malicious=true;await assert.rejects(io.write('test','{}',f),/Unexpected/);
 io.close();await assert.rejects(io.list(),Reconnect);
});
test('expired authorization and denied desktop permission require reconnect',async()=>{
 await assert.rejects(webDrive('mock',3600,async()=>new Response('',{status:401})).list(),Reconnect);
 await assert.rejects(desktopDrive({queryPermission:async()=>'denied'}).list(),Reconnect);
});
test('a different local folder can never receive a sync write',async()=>{
 let touched=false;
 const io=desktopDrive({getFileHandle:async name=>{if(name!=='PocketNotes.json')touched=true;return {getFile:async()=>new Blob(['{}'])}}});
 await assert.rejects(io.write(filename(uid()),'[]'),/original/);assert.equal(touched,false);
});

test('importing again reuses same-name, same-color folders and keeps note copies independent',()=>{
 const original=sample(),copies=imported(backupData(original.map(n=>({...n,example:false}))),original);
 assert.ok(copies.every(c=>c.kind==='note'));
 assert.equal(copies[0].folder,'starter-3');
 assert.notEqual(copies[0].id,original[4].id);
});
test('reloading or reconnecting without edits does not upload the notebook again',async()=>{
 const io=fakeDrive(),a=await device(io);
 await a.save(note('','No re-upload'));await a.sync();a.cache.clear();await a.sync();assert.equal(io.writes,1);
});
test('backup strips synchronization identifiers, saved revisions and tombstones',async()=>{
 const io=fakeDrive(),a=await device(io);
 await a.save(note('','Something'));await a.sync();
 const [item]=await a.rows();
 const data=backupData([item,{kind:'deleted',id:uid()}]);
 assert.equal(data.items.length,1);assert.ok(!data.items[0].author&&!data.items[0].clock&&!data.items[0].rev);
});

test('web sync verifies the stored bytes before reporting the first write',async()=>{
 const io=webDrive('mock',3600,async (url,params)=>{
  if(params.method==='POST')return new Response('',{headers:{Location:'https://www.googleapis.com/upload/drive/v3/files?upload_id=test'}});
  if(params.method==='PUT')return Response.json({id:'record',version:'8',name:'test'});
  return new Response('different content');
 });
 await assert.rejects(io.write('test','{}'),/could not be verified/);
});
test('Google client requests only the private app-data scope and rejects other origins',async()=>{
 const {WEB_CLIENT,authorize,isClient}=await import('./drive.mjs');
 assert.ok(isClient(WEB_CLIENT));
 const oldLocation=globalThis.location,oldWindow=globalThis.window;
 try{
  globalThis.location={origin:'https://example.test'};
  assert.throws(()=>authorize(WEB_CLIENT),/notebook website/);
  globalThis.location={origin:'https://blog.kelvinw.app'};
  let seen;
  globalThis.window={google:{accounts:{oauth2:{
   initTokenClient(opts){seen=opts;return {requestAccessToken(){opts.error_callback()}}}
  }}}};
  await assert.rejects(authorize(WEB_CLIENT),Reconnect);
  assert.equal(seen.scope,'https://www.googleapis.com/auth/drive.appdata');
  assert.equal(seen.include_granted_scopes,false);
  assert.equal(seen.client_id,WEB_CLIENT);
 }finally{globalThis.location=oldLocation;globalThis.window=oldWindow}
});
