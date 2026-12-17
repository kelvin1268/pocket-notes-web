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
