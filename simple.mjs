import {readable} from './model.mjs';
export const MiB=1024**2;
export const MAX_IMAGE=10*MiB;
export function sizeLabel(bytes){
 if(!Number.isFinite(bytes)||bytes<0)return 'Unknown';
 const i=Math.min(4,Math.max(0,Math.floor(Math.log(Math.max(1,bytes))/Math.log(1024))));
 return new Intl.NumberFormat('en',{maximumFractionDigits:i===0?0:1}).format(bytes/1024**i)+' '+['B','KB','MB','GB','TB'][i];
}
// Keep the first meaningful line as the label, even inside a checklist.
function* lines(node){
 if(!node)return;
 if(['paragraph','heading','codeBlock'].includes(node.type)){
  const value=(node.content||[]).map(part=>part.type==='hardBreak'?'\n':part.text||'').join('');
  for(const s of value.split(/\r?\n/))if(s.trim())yield s.trim();
  return;
 }
 for(const child of node.content||[])yield* lines(child);
}
export function lineTitle(row){
 if(row.title.trim())return row.title.trim();
 const heading=lines(row.body).next().value;
 if(heading)return heading.slice(0,96);
 return row.body?.content?.some(n=>n.type==='image')?'Photo note':'Untitled';
}
export function firstLine(row){
 const body=lines(row.body);
 if(!row.title.trim())body.next();
 let text='';
 for(const part of body){
  text+=(text?' ':'')+part;
  if(text.length>=160)break;
 }
 return text.slice(0,160);
}
export function backupData(rows){
 return {format:'pocket-notes-1',items:rows.filter(n=>!n.example&&['note','folder'].includes(n.kind)).map(({author,clock,rev,...rest})=>rest)};
}
export function matchesView(n,scope){
 if(scope==='trash')return n.trash;
 if(n.trash)return false;
 if(scope==='archive')return !!n.archive;
 if(n.archive)return false;
 if(scope==='examples')return n.example===true;
 if(n.example)return false;
 if(scope==='all')return true;
 if(scope==='star')return n.star;
 if(scope.startsWith('#'))return n.tags.includes(scope.slice(1));
 return n.folder===scope;
}
export function hasContent(row){
 return !!(row.title.trim()||readable(row.body)||row.body?.content?.some(b=>['image','horizontalRule'].includes(b.type)));
}
export function storageMessage(estimate){
 const {quota,usage}=estimate||{};
 if(!Number.isFinite(usage)||!Number.isFinite(quota)||quota<=0)return 'This browser has not provided a storage estimate.';
 const low=usage>=quota*.9;
 return (low?'Space is running low. ':'')+sizeLabel(usage)+' used of an estimated '+sizeLabel(quota)+' for this site.';
}
