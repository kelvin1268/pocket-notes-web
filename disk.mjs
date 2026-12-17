import {sample,uid,starterFolders} from './model.mjs';
import {snapshot,localChange,mergeRows} from './sync.mjs';

export function openDisk(name='pocket-notes-web-1'){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(name,1);
  req.onupgradeneeded=()=>{
   const table=req.result.createObjectStore('notebook',{keyPath:'id'});
   for(const row of sample())table.add({...row,rev:1});
  };
  req.onerror=()=>reject(req.error);
  req.onsuccess=()=>resolve(req.result);
 });
}
const visible=n=>n.kind==='note'||n.kind==='folder';
export function readAll(db){
 return new Promise((resolve,reject)=>{
   const q=db.transaction('notebook','readonly').objectStore('notebook').getAll();
   q.onsuccess=()=>resolve(q.result.filter(visible));
   q.onerror=()=>reject(q.error);
 });
}
// Keep the previous object store and version, so an upgrade never clears the notebook.
const META='@drive';
function transact(db,run){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('notebook','readwrite'),table=tx.objectStore('notebook');
  let result,error;
  function safe(callback){return ()=>{try{callback()}catch(e){error=e;tx.abort()}}}
  const request=table.get(META);
  request.onsuccess=safe(()=>run(table,request.result||{id:META,kind:'sync',device:uid(),seq:0},v=>{result=v},safe));
  tx.oncomplete=()=>resolve(result);
  tx.onabort=()=>reject(error||tx.error||new Error('Save failed'));
 });
}
export function commit(db,changes){
 return transact(db,(table,meta,finish,safe)=>{
  const results=[];
  for(const item of changes){
    const req=table.get(item.id);
    req.onsuccess=safe(()=>{
      const previous=req.result,saved=previous&&visible(previous)?previous:undefined;
      if((item.rev||0)!==(previous?.rev||0)){
        if(item.kind==='note'&&!item.remove){
          const recovered=localChange(null,{...item,id:uid(),title:(item.title||'Untitled').slice(0,670)+' (recovered)',trash:false,example:false,updated:Date.now()},meta.device);
          table.add(recovered);results.push({id:item.id,conflict:true,saved,recovered});
        }else results.push({id:item.id,conflict:true,saved});
      }else{
        const next=localChange(saved,item,meta.device);
        table.put(next);results.push({id:item.id,saved:item.remove?undefined:next});
      }
    });
  }
  meta.seq++;table.put(meta);finish(results);
 });
}
export function mergeDisk(db,incoming=[]){
 return transact(db,(table,meta,finish,safe)=>{
  const read=table.getAll();
  read.onsuccess=safe(()=>{
   const rows=read.result.filter(n=>n.id!==META);
   let migrated=false;
   // Old installations seeded random folder IDs. Normalize pristine starter
   // folders once so each new device does not add another four folders.
   if(!meta.initialized){
    for(const f of starterFolders){
     if(rows.some(n=>n.id===f.id))continue;
     const original=rows.find(n=>n.kind==='folder'&&n.title===f.title&&n.color===f.color&&n.rev===1&&rows.some(x=>x.example&&x.folder===n.id));
     if(!original)continue;
     const old=original.id;original.id=f.id;table.delete(old);table.put(original);
     for(const n of rows)if(n.folder===old){n.folder=f.id;table.put(n)}
     migrated=true;
    }
    meta.initialized=true;
   }
   for(const row of rows)if(!row.example&&!row.clock){
    row.author=meta.device;row.clock={[meta.device]:1};table.put(row);migrated=true;
   }
   const {changes,conflicts}=mergeRows(rows,incoming);
   const merged=new Map(rows.map(n=>[n.id,n]));
   for(const n of changes){table.put(n);merged.set(n.id,n)}
   if(changes.length||migrated)meta.seq++;
   table.put(meta);
   finish({data:snapshot(meta,[...merged.values()]),changes:changes.length+Number(migrated),conflicts});
  });
 });
}
export function driveFolder(db,handle){
 return transact(db,(table,meta,finish)=>{
  if(handle!==undefined){meta.handle=handle;table.put(meta)}
  finish(meta.handle);
 });
}
