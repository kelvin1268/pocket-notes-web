export const tones=['#3c83c5','#dc8044','#9574cc','#349b85','#d6677a','#b48f24','#71859f'];
export const uid=()=>crypto.randomUUID();
export const para=text=>text?{type:'paragraph',content:[{type:'text',text}]}:{type:'paragraph'};
const heading=text=>({...para(text),type:'heading',attrs:{level:2}});
const tasks=(...lines)=>({type:'taskList',content:lines.map(t=>({type:'taskItem',attrs:{checked:t.startsWith('+')},content:[para(t.replace(/^\+/,''))]}))});
export const content=(...blocks)=>({type:'doc',content:blocks});
export function readable(node){
 if(!node)return '';
 if(node.text)return node.text;
 return (node.content||[]).map(readable).join(['heading','paragraph'].includes(node.type)?'':' ').trim()
}
export const note=(folder='',title='',body=content(para('')))=>({id:uid(),kind:'note',title,folder,body,created:Date.now(),updated:Date.now(),tags:[],star:false,pin:false,trash:false,example:false});
export const folder=(title,color)=>({id:uid(),kind:'folder',title,color});
export const starterFolders=['Personal','Work','Ideas','Travel'].map((title,i)=>({title,color:tones[i],id:'starter-'+i}));
export function sample(){
 const folders=starterFolders.map(f=>({...f,kind:'folder'}));
 const items=[];
 function add(title,f,tags,hours,body,pin=false,star=false){
    const row=note(folders[f].id,title,body),date=Date.now()-hours*3600000;
    items.push({...row,tags,example:true,pin,star,created:date,updated:date});
 }
 add('Weekend at the lake',3,['getaway','outdoors'],.15,content(
   {type:'image',attrs:{src:'lake.webp',alt:'A cabin on an alpine lake at sunset'}},
   para('Two nights in a little red cabin, with the mountains just across the water. Get there before sunset on Friday and leave the rest of the evening open.'),
   heading('Saturday morning'),
   tasks('+Pack the coffee beans and hand grinder','Take the canoe out before breakfast','Walk the north shore trail with a camera'),
   heading('For the drive home'),para('Stop at the farm stand for apples and take the long road back through the valley.')
 ),true,true);
 add('Books to come back to',0,['reading'],4,content(para('A running list of books worth a second read, and a question to take into each one.'),heading('The Design of Everyday Things'),para('What does a door handle tell you before you touch it?'),heading('Invisible Cities'),para('Which of the cities feels closest to home?')),true);
 add('Project kickoff',1,['planning'],6,content(para('Start with one question. What should someone be able to do by the end of the first week?'),heading('Before the meeting'),tasks('Put together a small demo','Write down the two biggest unknowns','Set a date for the first review')));
 add('A month of small experiments',2,['creative'],28,content(para('Make one tiny thing every weekend. Keep it small enough to finish in an afternoon.'),tasks('Draw a map of a favorite walk','Print a set of postcards','Write a recipe from memory')),false,true);
 add('Sunday reset',0,['routine'],50,content(para('A few minutes to clear the desk and set up for the week.'),tasks('Back up the notebook','Choose three priorities','Make time for a long walk')));
 add('Coffee tasting notes',0,['routine'],79,content(para('Less bitterness this morning. The only change was a slightly coarser grind.'),heading('Next brew'),para('Keep the grind fixed and try a shorter brew time.')));
 add('Draft a better brief',1,['planning'],138,content(para('One page covering the reader, the decision and the evidence. Leave room for questions.')));
 return [...folders,...items];
}
const validImage=src=>src==='lake.webp'||typeof src==='string'&&src.length<14_000_000&&/^data:image\/(png|jpeg|webp|gif);base64,[a-zA-Z0-9+/=]+$/.test(src||'');
export {validImage};
export function clean(node,depth=0){
 if(!node||typeof node!=='object'||depth>50)throw Error('This backup contains an invalid document.');
 const type=node.type;
 if(!['doc','text','paragraph','heading','blockquote','bulletList','orderedList','listItem','taskList','taskItem','horizontalRule','codeBlock','hardBreak','image'].includes(type))throw Error('Unsupported document format.');
 const out={type};
 if(type==='text'){
  if(typeof node.text!=='string')throw Error('Invalid text');
  out.text=node.text;
 }
 if(type==='image'){
   if(!validImage(node.attrs?.src))return para('[Image unavailable in this backup]');
   out.attrs={src:node.attrs.src,alt:String(node.attrs.alt||'')};
 }
 if(type==='orderedList')out.attrs={start:Number.isSafeInteger(node.attrs?.start)?node.attrs.start:1};
 if(type==='codeBlock')out.attrs={language:typeof node.attrs?.language==='string'?node.attrs.language.slice(0,40):null};
 if(type==='taskItem')out.attrs={checked:!!node.attrs?.checked};
 if(type==='heading')out.attrs={level:[1,2,3].includes(node.attrs?.level)?node.attrs.level:2};
 if(node.marks)out.marks=node.marks.flatMap(m=>{
   if(['bold','italic','underline','strike','highlight','code'].includes(m.type))return [{type:m.type}];
   if(m.type==='link'&&/^(https?:\/\/|mailto:)/i.test(m.attrs?.href))return [{type:'link',attrs:{href:String(m.attrs.href)}}];
   return [];
 });
 if(node.content)out.content=node.content.map(n=>clean(n,depth+1));
 return out;
}
export function imported(raw,existing=[]){
 if(!raw||!Array.isArray(raw.items)||!['pocket-notes-1',1].includes(raw.format))throw Error('Choose a Pocket Notes JSON backup.');
 const folders=new Map(),output=[];
 const key=f=>JSON.stringify([f.title.trim().toLowerCase(),f.color.toLowerCase()]);
 const available=new Map(existing.filter(f=>f.kind==='folder').map(f=>[key(f),f.id]));
 for(const f of raw.items.filter(i=>i.kind==='folder')){
   const copy=folder(String(f.title).slice(0,60),/^#[a-f0-9]{6}$/i.test(f.color)?f.color:tones[0]);
   const k=key(copy);
   if(!available.has(k)){available.set(k,copy.id);output.push(copy)}
   folders.set(f.id,available.get(k));
 }
 const rows=raw.items.filter(i=>i.kind==='note');
 if(!rows.length)throw Error('The backup has no notes.');
 for(const n of rows){
   if(n.body?.type!=='doc')throw Error('Invalid note format.');
   const v=note(folders.get(n.folder)||'',String(n.title||'').slice(0,700),clean(n.body));
   v.tags=Array.isArray(n.tags)?n.tags.filter(t=>typeof t==='string').slice(0,60).map(t=>t.slice(0,42)):[];
   v.archive=!!n.archive;v.pin=!!(n.pin??n.pinned);v.star=!!(n.star??n.favorite);v.trash=!!n.trash;
   for(const k of ['created','updated'])if(Number.isFinite(n[k])&&n[k]>0&&n[k]<9e12)v[k]=n[k];
   output.push(v);
 }
 return output;
}
