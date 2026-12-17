import {sample,uid} from './model.mjs';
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
export function readAll(db){
 return new Promise((resolve,reject)=>{
   const q=db.transaction('notebook','readonly').objectStore('notebook').getAll();
   q.onsuccess=()=>resolve(q.result);
   q.onerror=()=>reject(q.error);
 });
}
// A new edit never silently replaces a newer copy written by another tab.
export function commit(db,changes){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('notebook','readwrite'),table=tx.objectStore('notebook');
  const results=[];
  for(const item of changes){
    const req=table.get(item.id);
    req.onsuccess=()=>{
      const saved=req.result;
      if((item.rev||0)!==(saved?.rev||0)){
        if(item.kind==='note'&&!item.remove){
          const recovered={...item,id:uid(),title:(item.title||'Untitled')+' (recovered)',rev:1,trash:false,updated:Date.now()};
          table.add(recovered);results.push({id:item.id,conflict:true,saved,recovered});
        }else results.push({id:item.id,conflict:true,saved});
      }else if(item.remove){
        table.delete(item.id);results.push({id:item.id});
      }else{
        const next={...item,rev:(item.rev||0)+1};
        table.put(next);results.push({id:item.id,saved:next});
      }
    };
  }
  tx.oncomplete=()=>resolve(results);
  tx.onabort=()=>reject(tx.error||new Error('Save failed'));
 });
}
