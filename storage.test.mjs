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
