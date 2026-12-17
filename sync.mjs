import {clean} from './model.mjs';

// Each device writes its own snapshot. No device overwrites another's file.
// Every record remembers which edits on other devices it has already seen.
export const FORMAT='pocket-drive-1';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const key=/^[a-zA-Z0-9_-]{1,160}$/;
const validKey=id=>typeof id==='string'&&key.test(id)&&!['__proto__','constructor','prototype'].includes(id);
function insist(valid){
 if(!valid)throw Error('An invalid sync file was found. Your local notebook is safe.');
}
export function localChange(saved,change,device){
 const tick=(saved?.clock?.[device]||0)+1;
 const item=change.remove?{id:change.id,kind:'deleted',of:change.kind}:change;
 return {...item,rev:(saved?.rev||0)+1,author:device,clock:{...saved?.clock,[device]:tick}};
}
export function validateSnapshot(raw,check=()=>{}){
 insist(raw?.format===FORMAT&&uuid.test(raw.device)&&Number.isSafeInteger(raw.seq)&&raw.seq>=0&&Array.isArray(raw.items));
 const seen=new Set();
 const items=raw.items.map(n=>{
  insist(n&&validKey(n.id)&&!seen.has(n.id)&&uuid.test(n.author)&&n.clock&&Object.hasOwn(n.clock,n.author));
  seen.add(n.id);
  insist(Object.entries(n.clock).every(([d,c])=>uuid.test(d)&&Number.isSafeInteger(c)&&c>0));
  const common={id:n.id,kind:n.kind,clock:n.clock,author:n.author};
  if(n.kind==='deleted'){
   insist(['note','folder'].includes(n.of));return {...common,of:n.of};
  }
  insist(typeof n.title==='string');
  if(n.kind==='folder'){
   insist(/^#[a-f0-9]{6}$/i.test(n.color)&&n.title.length<=60);
   return {...common,title:n.title,color:n.color};
  }
  insist(n.kind==='note'&&n.title.length<=900&&n.body?.type==='doc'&&(n.folder===''||validKey(n.folder)));
  insist(Array.isArray(n.tags)&&n.tags.every(t=>typeof t==='string'&&t.length<=100));
  insist([n.created,n.updated].every(t=>Number.isSafeInteger(t)&&t>0&&t<9e12));
  const body=clean(n.body);
  check(body);
  return {...common,title:n.title,created:n.created,updated:n.updated,body,folder:n.folder,
    tags:n.tags,pin:!!n.pin,star:!!n.star,archive:!!n.archive,trash:!!n.trash,example:false};
 });
 return {format:FORMAT,device:raw.device,seq:raw.seq,items};
}
const covers=(a,b)=>Object.entries(b.clock).every(([d,c])=>(a.clock[d]||0)>=c);
const typeOf=n=>n.kind==='deleted'?n.of:n.kind;
function recoveryId(row){
 // Same concurrent edit discovered on two computers yields the same copy.
 const source=[row.id,row.author,row.clock[row.author]].join('.');
 let a=2166136261,b=333555111;
 for(const c of source){a=Math.imul(a^c.charCodeAt(0),16777619);b=Math.imul(b^c.charCodeAt(0),2246822519)}
 return 'recovered-'+row.author+'-'+(a>>>0).toString(16)+'-'+(b>>>0).toString(16);
}
export function mergeRows(existing,incoming){
 const result=new Map(existing.map(v=>[v.id,v])),changed=new Map();
 let conflicts=0;
 function set(n){
  const next={...n,rev:(result.get(n.id)?.rev||0)+1};
  result.set(n.id,next);changed.set(n.id,next);
 }
 for(const other of incoming){
  const ours=result.get(other.id);
  if(!ours){set(other);continue}
  insist(!ours.example&&ours.clock&&typeOf(ours)===typeOf(other));
  if(covers(ours,other))continue;
  if(covers(other,ours)){set(other);continue}
  // Concurrent removal keeps the original deleted while preserving the edit as a copy.
  let [winner,copy]=[ours,other].sort((a,b)=>Number(b.kind==='deleted')-Number(a.kind==='deleted')||b.author.localeCompare(a.author));
  const clock={...winner.clock};
  for(const [d,c] of Object.entries(copy.clock))clock[d]=Math.max(clock[d]||0,c);
  set({...winner,clock});
  if(copy.kind==='note'){
   const id=recoveryId(copy);
   if(!result.has(id)){
    set({...copy,id,title:(copy.title||'Untitled').slice(0,670)+' (recovered)',archive:false,trash:false});
    conflicts++;
   }
  }
 }
 return {changes:[...changed.values()],conflicts};
}
export function snapshot(meta,rows){
 const items=rows.filter(n=>!n.example&&['note','folder','deleted'].includes(n.kind)).map(({rev,...n})=>n);
 return {format:FORMAT,device:meta.device,seq:meta.seq,items};
}
export const filename=device=>'pocket-v1-'+device+'.json';
export const isSyncName=n=>/^pocket-v1-[0-9a-f-]{36}\.json$/.test(n);
export async function exchange(store,io,cache,check,guard=()=>{}){
 guard();
 const files=await io.list(),incoming=[],processed=[],seenSeq=new Map();
 for(const file of files){
  if(!isSyncName(file.name)||cache.get(file.id)===file.version)continue;
  guard();
  const raw=validateSnapshot(await io.read(file),check);
  insist(file.name===filename(raw.device));
  for(const item of raw.items)incoming.push(item);
  processed.push(file);seenSeq.set(file.id,raw.seq);
 }
 guard();
 const {data,changes,conflicts}=await store.merge(incoming);
 for(const file of processed)cache.set(file.id,file.version);
 const ownName=filename(data.device);
 const own=files.filter(f=>f.name===ownName).sort((a,b)=>String(a.id).localeCompare(String(b.id)))[0];
 const signature=own&&own.id+'@'+own.version;
 if(own&&seenSeq.get(own.id)===data.seq){
  cache.set('mine',signature);cache.set('seq',data.seq);
 }else if(!own||cache.get('mine')!==signature||cache.get('seq')!==data.seq){
  guard();
  const saved=await io.write(ownName,JSON.stringify(data),own);
  guard();
  cache.set(saved.id,saved.version);
  cache.set('mine',saved.id+'@'+saved.version);cache.set('seq',data.seq);
 }
 return {changes,conflicts,seq:data.seq};
}
