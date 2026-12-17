import {Editor,getSchema} from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import {TaskList,TaskItem} from '@tiptap/extension-list';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import Highlight from '@tiptap/extension-highlight';
import {createElement,Plus,Menu,FileText,ChevronRight,ChevronLeft,ChevronDown,Search,Settings,Star,Pin,PinOff,Folder,FolderPlus,Trash2,ArrowDownWideNarrow,HardDrive,SquarePen,Maximize2,Minimize2,Ellipsis,Check,CheckCheck,Calendar,Tags,X,Undo2,Redo2,Bold,Italic,Underline,Strikethrough,Highlighter,List,ListOrdered,ListChecks,Quote,Code2,Link2,Image as Picture,Download,Upload,Copy,RotateCcw,Sun,Moon,NotebookPen,FolderInput,PenLine,Archive,ArchiveRestore,TriangleAlert,Hash,Cloud,RefreshCw,CloudOff} from 'lucide';
import {exchange,FORMAT,validateSnapshot,filename} from './sync.mjs';
import {WEB_CLIENT,loadIdentity,authorize,desktopDrive,verifyFolder,isClient,Reconnect} from './drive.mjs';
import {readAll,openDisk,commit,mergeDisk,driveFolder} from './disk.mjs';
import {tones,note,readable,folder,uid,imported,validImage} from './model.mjs';
const icons={Plus,Menu,FileText,ChevronRight,ChevronLeft,ChevronDown,Search,Settings,Star,Pin,PinOff,Folder,FolderPlus,Trash2,ArrowDownWideNarrow,HardDrive,SquarePen,Maximize2,Minimize2,Ellipsis,Check,CheckCheck,Calendar,Tags,X,Undo2,Redo2,Bold,Italic,Underline,Strikethrough,Highlighter,List,ListOrdered,ListChecks,Quote,Code2,Link2,Picture,Download,Upload,Copy,RotateCcw,Sun,Moon,NotebookPen,FolderInput,PenLine,Archive,ArchiveRestore,TriangleAlert,Hash,Cloud,RefreshCw,CloudOff};
const $=q=>document.querySelector(q);
const icon=(name,size=18)=>createElement(icons[name],{width:size,height:size,'stroke-width':1.8,'aria-hidden':'true'}).outerHTML;
document.querySelectorAll('[data-icon]').forEach(x=>x.outerHTML=icon(x.dataset.icon,19));
const escape=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
import {lineTitle as visibleTitle,firstLine,hasContent,matchesView,MAX_IMAGE,storageMessage,backupData,sizeLabel} from './simple.mjs';
const scenery=LAKE;
const protectedDomain=location.hostname==='blog.kelvinw.app';
let account='',spaceId='local',channel,locked=false;
async function session(){
 if(!protectedDomain)return '';
 const result=await fetch('/cdn-cgi/access/get-identity',{credentials:'same-origin',cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(12000)});
 if(!result.ok)throw Error('Authentication required');
 const {email}=await result.json();
 if(typeof email!=='string'||!email.includes('@'))throw Error('Missing email');
 return email.trim().toLowerCase();
}
async function nameFor(email){
 if(!email)return 'local';
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(email));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
function lockPage(){
 locked=true;stopDrive();modal.close();hide();app.hidden=true;editor?.destroy();editor=null;
 $('#start').hidden=false;
 $('#start').innerHTML='<h2>Sign in to Pocket Notes</h2><p>Please verify your email to reopen your notebook.</p><a class="filled" style="display:inline-flex;align-items:center" href="./">Sign in</a>';
}
async function checkAccount(){
 if(!protectedDomain||locked||!account)return;
 try{if(await session()===account)return true}
 catch{}
 lockPage();return false
}
const pref=(key,fallback='')=>{try{return localStorage.getItem('pocket-web:'+spaceId+':'+key)??fallback}catch{return fallback}};
const savePref=(key,v)=>{try{localStorage.setItem('pocket-web:'+spaceId+':'+key,v)}catch{}};
const app=$('#app'),title=$('#title'),query=$('#query'),popup=$('#popup'),modal=$('#dialog');
let db,rows=[],scope='all',chosen='',editor,sort=pref('sort','updated'),messageTimer,writing=false,queued=new Map(),seq=0,broken=false;

let draft=null;
const current=()=>draft?.id===chosen?draft:rows.find(n=>n.id===chosen&&n.kind==='note');
const folders=()=>rows.filter(n=>n.kind==='folder').sort((a,b)=>a.title.localeCompare(b.title));
const notes=()=>rows.filter(n=>n.kind==='note');
const findFolder=f=>folders().find(d=>d.id===f);
const labels={all:'All notes',star:'Favorites',archive:'Archive',trash:'Trash',examples:'Examples'};
const label=()=>labels[scope]||findFolder(scope)?.title||scope;
const active=n=>!n.trash&&!n.archive&&!n.example;
const matches=n=>matchesView(n,scope);
const tagSet=()=>[...new Set(notes().filter(active).flatMap(n=>n.tags))].sort();
function filtered(){
 const txt=query.value.trim().toLowerCase();
 return notes().filter(n=>matches(n)&&(!txt||[n.title,readable(n.body),findFolder(n.folder)?.title,n.tags.map(t=>'#'+t).join(' ')].join(' ').toLowerCase().includes(txt))).sort((a,b)=>(scope==='trash'||scope==='archive'?0:Number(b.pin)-Number(a.pin))||(sort==='title'?visibleTitle(a).localeCompare(visibleTitle(b)):b[sort]-a[sort]));
}
function notify(text){
 clearTimeout(messageTimer);$('#toast').textContent=text;$('#toast').hidden=false;
 messageTimer=setTimeout(()=>$('#toast').hidden=true,3600);
}
function status(){
 const target=$('#status');
 const label=broken?'Retry save':queued.size||writing?'Saving…':drive||driveError||pref('provider')?driveLabel():draft?'This browser':'Saved locally';
 const symbol=broken?'TriangleAlert':driveError?'CloudOff':writing||queued.size?'HardDrive':syncing?'RefreshCw':drive&&!dirty?(drive.kind==='web'?'Cloud':'Folder'):draft?'HardDrive':'Check';
 target.innerHTML=icon(symbol,16)+'<span>'+escape(label)+'</span>';
 target.classList.toggle('error',broken||!!driveError);
 target.setAttribute('aria-label',label+'. Storage and backup');
 target.title=broken?'Storage error. Retry save or export a backup.':driveError||label+'. Click for storage and backup options.';
}
function queue(row){
 queued.set(row.id,{...row});seq++;status();
 if(!writing)void flush();
}
async function flush(){
 if(writing||!queued.size)return;
 writing=true;broken=false;status();
 try{
  while(queued.size){
   const batch=[...queued.values()];
   const results=await commit(db,batch);
   for(const r of results){
    const pending=queued.get(r.id),local=rows.find(n=>n.id===r.id);
    if(r.conflict){
     queued.delete(r.id);
     rows=rows.filter(v=>v.id!==r.id);
     if(r.saved)rows.push(r.saved);
     if(r.recovered){
      const rescue={...r.recovered,...(local?{title:(local.title||'Untitled')+' (recovered)',body:local.body,tags:local.tags}:{})};
      rows.push(rescue);
      if(local)queue(rescue);
      if(chosen===r.id)chosen=rescue.id;
     }
     draw(true);notify('A newer edit was found. Check the recovered copy.');continue;
    }
    if(local&&r.saved)local.rev=r.saved.rev;
    if(batch.includes(pending))queued.delete(r.id);
    else if(pending&&r.saved)pending.rev=r.saved.rev;
   }
   channel?.postMessage('changed');requestSync();
  }
 }catch(err){
   broken=true;notify(err.name==='QuotaExceededError'?'Storage is full. Download a backup before closing this page.':'Cannot save. Export a backup before closing this page.');
 }finally{writing=false;status();if(pullPending&&!queued.size)void syncTabs()}
}
async function syncTabs(){
 if(locked||!db)return;
 if(writing||queued.size){pullPending=true;return}
 pullPending=false;
 const at=seq,latest=await readAll(db);
 if(locked)return;
 if(at!==seq||queued.size){pullPending=true;if(!writing&&!queued.size)void syncTabs();return}
 const old=current();rows=latest;
 if(!scope.startsWith('#')&&!Object.hasOwn(labels,scope)&&!findFolder(scope))scope='all';
 if(draft&&scope==='all'&&!hasContent(draft)&&filtered().length&&!app.classList.contains('in-note'))releaseDraft();
 const reload=old?.rev!==current()?.rev||!current();
 if(reload)hide();
 draw(reload);
}

window.addEventListener('beforeunload',event=>{if(writing||queued.size){event.preventDefault();event.returnValue=''}});
const btn=(a,html,extra='')=>`<button data-act="${a}" ${extra}>${html}</button>`;
const mini=(a,i,txt)=>btn(a,icon(i,17),`title="${txt}" aria-label="${txt}"`);
const dot=f=>`<span class="dot" style="background:${f.color}"></span>`;
const folderSymbol=f=>`<span class="fold" style="color:${f?.color||'var(--sub)'}">${icon('Folder',18)}</span>`;
function drawNav(){
 const counts=notes();
 const nav=(id,ic,title,num)=>btn('scope',ic+`<span>${escape(title)}</span><small>${num}</small>`,`class="nav ${id===scope?'selected':''}" data-id="${escape(id)}"`);
 $('#nav').innerHTML=nav('all',icon('FileText'),'All notes',counts.filter(active).length)
 +nav('star',icon('Star'),'Favorites',counts.filter(n=>active(n)&&n.star).length)
 +nav('archive',icon('Archive'),'Archive',counts.filter(n=>n.archive&&!n.trash).length)
 +nav('trash',icon('Trash2'),'Trash',counts.filter(n=>n.trash).length)
 +(counts.some(n=>matchesView(n,'examples'))?nav('examples',icon('NotebookPen'),'Examples',counts.filter(n=>matchesView(n,'examples')).length):'')
 +`<h3>Folders ${mini('folder','Plus','Add folder')}</h3>`
 +folders().map(f=>`<div class="folderRow">${nav(f.id,folderSymbol(f),f.title,counts.filter(n=>active(n)&&n.folder===f.id).length)}${btn('editfolder',icon('Ellipsis',16),`aria-label="Edit ${escape(f.title)}" title="Edit folder" data-id="${f.id}"`)}</div>`).join('')
 +(tagSet().length?'<h3>Tags</h3>'+tagSet().map(t=>nav('#'+t,icon('Hash',16),t,'')).join(''):'');
}
function dateShort(time){
 const today=new Date(),date=new Date(time);
 if(today.toDateString()===date.toDateString())return date.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
 today.setDate(today.getDate()-1);
 return today.toDateString()===date.toDateString()?'Yesterday':date.toLocaleDateString('en-US',{month:'short',day:'numeric'});
}

function drawList(){
 $('#scope').textContent=label();
 const items=filtered();
 let previous='';
 $('#list').innerHTML=items.map(n=>{
  const group=n.pin&&!n.trash&&!n.archive?'Pinned':'';
  const hd=previous===group?'':group?' <h3>'+icon('Pin',14)+' Pinned</h3>':'<h3>Other notes</h3>';
  previous=group;
  const f=findFolder(n.folder);
  const preview=firstLine(n);
  return hd+btn('open',`<strong><span>${escape(visibleTitle(n))}</span>${n.star?icon('Star',15):''}</strong>
    ${preview?`<span class="preview">${escape(preview)}</span>`:''}
    <small>${dateShort(n.updated)}${f?`<b></b>${dot(f)}<span>${escape(f.title)}</span>`:''}</small>`,`data-id="${n.id}" class="previewRow ${n.id===chosen?'here':''}" aria-current="${n.id===chosen?'true':'false'}"`);
 }).join('')||(query.value?`<div class="none">No matches ${btn('clear','Clear search')}</div>`:
 scope==='all'?`<section class="intro"><img src="${scenery}" alt=""><p>Your notes will appear here.</p>${btn('import','Import a backup')}</section>`:
 `<div class="none">${scope==='trash'?'Trash is empty':scope==='archive'?'Archive is empty':'No notes here yet'}</div>`);
}
function drawMeta(n){
 const f=findFolder(n.folder);
 $('#star').hidden=!!n.trash;
 $('#star').title=n.star?'Remove favorite':'Add favorite';
 $('#star').setAttribute('aria-label',$('#star').title);
 $('#star').classList.toggle('gold',n.star);
 $('#star').innerHTML=icon('Star',19);
 const meta=$('#meta');
 meta.hidden=!n.example&&!f&&!n.tags.length&&!n.archive;
 meta.innerHTML=(n.example?'<span class="example">Example</span>':'')+(n.archive?'<span class="example">Archived</span>':'')+
 (f?btn('move',folderSymbol(f)+escape(f.title),'class="crumb" title="Move to folder"'+(n.trash?' disabled':'')):'')+
 n.tags.map((t,i)=>btn('tagfilter','#'+escape(t),`class="label c${i%3}" data-id="${escape(t)}"`)).join('');
 $('#tools').hidden=!!n.trash;
 $('#trashBanner').hidden=!n.trash;
 title.readOnly=!!n.trash;
}

function resize(){
 title.style.height='auto';
 if(title.clientWidth&&title.value)title.style.height=title.scrollHeight+'px';
}

function releaseDraft(){
 if(draft?.id===chosen)chosen='';
 draft=null;
}
function makeDraft(){
 const n=note(findFolder(scope)?.id||'');
 if(scope==='star')n.star=true;
 if(scope.startsWith('#'))n.tags=[scope.slice(1)];
 chosen=n.id;draft=n;
}
function mutate(changes,stamp=false){
 const n=current();if(!n||locked)return;
 Object.assign(n,changes);
 if(n===draft){
   if(!hasContent(n)){drawMeta(n);return}
   rows.push(n);draft=null;savePref('last',n.id);
 }
 if(scope==='examples'){
   scope='all';query.value='';
 }
 const wasExample=n.example;
 n.example=false;if(stamp)n.updated=Date.now();
 queue(n);drawList();if(!stamp||wasExample){drawNav();drawMeta(n)}
}
function draw(reload=false){
 drawNav();
 if(!current()||!matches(current())){
   releaseDraft();chosen=filtered()[0]?.id||'';reload=true;
   if(!chosen&&!query.value&&scope==='all')makeDraft();
 }
 drawList();status();
 const n=current();
 $('#empty').hidden=!!n;
 for(const el of [$('#scroll'),$('.bar'),$('#tools'),$('#trashBanner')])el.hidden=!n;
 if(!app.classList.contains('focused')||!n){$('#expand').innerHTML=icon('Maximize2');$('#expand').title='Focus mode';$('#expand').setAttribute('aria-label','Focus mode')}
 if(!n){
   editor?.destroy();editor=null;$('#body').replaceChildren();title.value='';
   app.classList.remove('in-note','focused');
   $('#empty').innerHTML=icon('NotebookPen',32)+`<h2>${query.value?'No matching notes':scope==='trash'?'Trash is empty':scope==='archive'?'Archive is empty':'No notes here yet'}</h2>`+btn(query.value?'clear':'new',query.value?'Clear search':'New note','class="filled"');
   return;
 }
 if(!draft&&active(n))savePref('last',n.id);
 drawMeta(n);
 if(reload||!editor){
   title.value=n.title;
   openEditor(n);
   $('#scroll').scrollTop=0;resize();requestAnimationFrame(resize);
 }
}
function go(s){
 releaseDraft();scope=s;query.value='';chosen='';app.classList.remove('focused','in-note');$('#list').scrollTop=0;
 draw(true)
}
function select(id){
 releaseDraft();chosen=id;app.classList.add('in-note');draw(true);
}
function create(){
 if(scope==='trash'||scope==='archive'||scope==='examples')scope='all';
 releaseDraft();query.value='';makeDraft();app.classList.add('in-note');
 $('#list').scrollTop=0;draw(true);editor.commands.focus('start');
}

const pic=Image.extend({
 parseHTML(){return [{tag:'img[src]',getAttrs:el=>validImage(el.getAttribute('src'))?{src:el.getAttribute('src'),alt:el.alt}:false}]},
 renderHTML({HTMLAttributes:a}){return ['img',{src:a.src==='lake.webp'?scenery:validImage(a.src)?a.src:'',alt:a.alt||'',draggable:'true'}]}
}).configure({allowBase64:true});
async function imageIn(f){
 const target=editor;if(!target?.isEditable)return;
 if(!['image/png','image/jpeg','image/webp','image/gif'].includes(f.type)||f.size>MAX_IMAGE)return notify('Choose a PNG, JPEG, GIF or WebP up to 10 MB.');
 const reader=new FileReader();
 reader.onload=()=>{if(editor===target&&target.isEditable)target.chain().focus().setImage({src:reader.result,alt:f.name}).run()};
 reader.onerror=()=>notify('Could not read the image.');reader.readAsDataURL(f);
}
const extensions=()=>[StarterKit.configure({heading:{levels:[1,2,3]},link:{openOnClick:false,defaultProtocol:'https'}}),TaskList,TaskItem.configure({nested:true}),Highlight,Placeholder.configure({placeholder:'Start writing…'}),pic];
const schema=getSchema(extensions());
const checkDocument=body=>schema.nodeFromJSON(body).check();
function openEditor(n){
 editor?.destroy();$('#body').replaceChildren();
 editor=new Editor({
  element:$('#body'),editable:!n.trash,
  extensions:extensions(),
  content:n.body,
  editorProps:{
    attributes:{'aria-label':'Note body',role:'textbox','aria-multiline':'true',spellcheck:'true'},
    handlePaste(_,ev){const img=ev.clipboardData?.files[0];if(img?.type.startsWith('image/')){imageIn(img);return true}return false},
    handleDrop(_,ev,_s,moved){const img=ev.dataTransfer?.files[0];if(!moved&&img){imageIn(img);return true}return false},
    handleClick(_,pos,ev){const a=ev.target.closest('a');if(a&&(ev.ctrlKey||ev.metaKey)&&/^(https?:|mailto:)/.test(a.href)){window.open(a.href,'_blank','noopener,noreferrer');return true}return false}
  },
  onUpdate({editor:e}){if(e!==editor||n.id!==chosen||!current()||current().trash||locked)return;mutate({body:e.getJSON()},true);},
  onTransaction({editor:e}){if(e===editor)reflect()}
 });
 reflect();
}
const actions=[
 ['Bold','Bold','bold','toggleBold'],['Italic','Italic','italic','toggleItalic'],['Underline','Underline','underline','toggleUnderline'],
 ['Strikethrough','Strikethrough','strike','toggleStrike'],['Highlight','Highlighter','highlight','toggleHighlight'],null,
 ['Bulleted list','List','bulletList','toggleBulletList'],['Numbered list','ListOrdered','orderedList','toggleOrderedList'],['Checklist','ListChecks','taskList','toggleTaskList'],null,
 ['Quote','Quote','blockquote','toggleBlockquote'],['Code block','Code2','codeBlock','toggleCodeBlock'],['Link','Link2','link','link'],['Insert image','Picture','','image'],null,['Undo','Undo2','','undo'],['Redo','Redo2','','redo']
];

const tool=(i,cls='')=>{
 const t=actions[i];
 return btn('style',icon(t[1]),`title="${t[0]}" aria-label="${t[0]}" class="${cls}" data-id="${i}"`)
};
$('#tools').innerHTML=btn('format','Aa','id="format" aria-label="More formatting" title="More formatting"')+
 '<span class="line"></span>'+tool(0)+tool(1,'wide')+tool(6,'wide')+tool(8)+tool(12,'wide')+tool(13);
function reflect(){
 if(!editor)return;
 const h=[1,2,3].find(i=>editor.isActive('heading',{level:i}));
 $('#format').innerHTML=(h?'H'+h:'Aa')+icon('ChevronDown',13);
 $('#tools').querySelectorAll('[data-id]').forEach(el=>{
  const t=actions[el.dataset.id];
  el.classList.toggle('on',!!t[2]&&editor.isActive(t[2]));
 });
}

function style(i){
 const t=actions[i];
 if(!editor||current().trash)return;
 if(t[3]==='image')$('#photo').click();
 else if(t[3]==='link')linkBox();
 else editor.chain().focus()[t[3]]().run();
}
$('#tools').onmousedown=e=>e.preventDefault();
title.oninput=()=>{resize();mutate({title:title.value.replace(/[\n\r]/g,' ')},true)};
title.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&!title.readOnly){e.preventDefault();editor?.commands.focus('start')}};
query.oninput=()=>{releaseDraft();chosen='';draw(true);$('#list').scrollTop=0};
query.onkeydown=e=>{if(e.key==='Enter'&&filtered().length)select(filtered()[0].id)};
$('#photo').onchange=e=>{if(e.target.files[0])imageIn(e.target.files[0]);e.target.value=''};
let handler=()=>{};
function closeNav(){
 $('#nav').hidden=true;$('#browse').setAttribute('aria-expanded','false');
}
function hide(){popup.hidden=true;popup.innerHTML='';closeNav()}
function pop(anchor,options){
 popup.innerHTML=options.filter(Boolean).map(([v,text,ic='',on=false,danger=false])=>btn('option',(ic?icon(ic,17):'')+escape(text)+(on?icon('Check',16):''),`data-id="${escape(v)}" class="${danger?'red':''}"`)).join('');
 popup.hidden=false;
 const rect=anchor.getBoundingClientRect();
 const rect2=popup.getBoundingClientRect();
 popup.style.left=Math.max(8,Math.min(innerWidth-rect2.width-8,rect.left))+'px';
 popup.style.top=(rect.bottom+rect2.height+12<innerHeight?rect.bottom+7:Math.max(7,rect.top-rect2.height-6))+'px';
 handler=value=>options.find(o=>o&&String(o[0])===value)?.[5]?.(value);
}
const item=(value,text,ic,on,fn,red=false)=>[value,text,ic,on,red,fn];
function box(label,body,ok,fn,destructive=false){
 modal.innerHTML=`<form><header><h2>${escape(label)}</h2>${btn('close',icon('X'),'type="button" aria-label="Close"')}</header>${body}${ok?`<footer><button type="button" data-act="close">Cancel</button><button type="submit" class="filled ${destructive?'danger':''}">${ok}</button></footer>`:''}</form>`;
 modal.querySelectorAll('button[data-act]').forEach(b=>b.type='button');
 modal.querySelector('form').onsubmit=e=>{
   e.preventDefault();const data=new FormData(e.target);
   if(fn?.(data)===false)return;
   modal.close();
 };
 if(!modal.open)modal.showModal();
 const input=modal.querySelector('input[type=text]');input?.focus();input?.select();
}
function folderBox(id){
 const f=findFolder(id);
 box(f?'Edit folder':'New folder',`<input type="text" name="name" aria-label="Folder name" required maxlength="60" placeholder="Folder name" value="${escape(f?.title)}"><div class="tones">${tones.map((c,i)=>`<label style="background:${c}"><input type="radio" name="color" value="${c}" ${c===(f?.color||tones[folders().length%tones.length])?'checked':''} aria-label="Color ${i+1}">${icon('Check',17)}</label>`).join('')}</div>${f?btn('removefolder','Remove folder',`data-id="${id}" class="red"`):''}`,f?'Save':'Create',form=>{
  const name=form.get('name').trim(),color=form.get('color');
  if(!name)return false;
  const obj=f||folder(name,color);Object.assign(obj,{title:name,color});if(!f)rows.push(obj);queue(obj);
  if(!f)go(obj.id);else draw();
 });
}
function linkBox(){
 if(!editor?.isEditable)return;
 const existing=editor.getAttributes('link')?.href||'';
 box('Link',`<input aria-label="Link URL" type="text" name="url" placeholder="https://" value="${escape(existing)}">${existing?'<p>Clear the address to remove this link.</p>':''}`,'Apply',data=>{
  const v=data.get('url').trim(),url=/^(https?:\/\/|mailto:)/i.test(v)?v:'https://'+v;
  if(!v){editor.chain().focus().extendMarkRange('link').unsetLink().run();return}
  try{const u=new URL(url);if(!['http:','https:','mailto:'].includes(u.protocol))throw Error()}catch{$('dialog input').setCustomValidity('Enter a valid address');$('dialog input').reportValidity();$('dialog input').oninput=e=>e.target.setCustomValidity('');return false}
  if(editor.state.selection.empty&&!existing)editor.chain().focus().insertContent({type:'text',text:v,marks:[{type:'link',attrs:{href:url}}]}).run();
  else editor.chain().focus().extendMarkRange('link').setLink({href:url}).run();
 });
}
function saveFile(filename,data,type='application/json'){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type}));a.download=filename;
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
function options(){
 const dark=document.documentElement.classList.contains('night');
 box('Settings',`${account?'<p>Signed in as <b>'+escape(account)+'</b></p>':''}<div class="options">
 ${btn('backup',icon('HardDrive')+'Storage &amp; backup')}
 ${btn('theme',icon(dark?'Sun':'Moon')+(dark?'Use light mode':'Use dark mode'))}
 ${account?btn('logout',icon('ChevronRight')+'Sign out'):''}
 </div><p>Press / to search. Press Alt + N for a new note.</p>`);
}
let drive=null,driveCache=new Map(),driveError='',driveState='',syncing=false,dirty=false;
let syncTimer,connectId=0,pullPending=false,driveEmail='',quotaText='',lastSaved='';
const clientId=()=>WEB_CLIENT||pref('clientId');
const desktopAvailable=()=>typeof window.showDirectoryPicker==='function';
const driveLabel=()=>driveError?'Sync paused':syncing?'Syncing…':dirty?'Saved locally':drive?.kind==='web'?'Drive synced':drive?'Folder saved':pref('provider')?'Reconnect Drive':'This browser';
function repaint(){
 status();
 const label=$('#cloud-label');
 if(label)label.textContent=drive?driveLabel():pref('provider')?'Reconnect Drive':'Google Drive';
 const details=$('#drive-details');
 if(details)details.textContent=driveError||driveState||(drive?
   (drive.kind==='web'?'Connected to '+driveEmail+'. '+quotaText:'Drive for desktop handles upload from the selected folder.')+
    (lastSaved?' Last checked at '+lastSaved+'.':''):'Save on this device and sync with your other devices.');
 const currentStatus=$('#drive-state');
 if(currentStatus)currentStatus.textContent=driveLabel();
 const syncButton=$('dialog [data-act="syncnow"]');if(syncButton)syncButton.disabled=syncing;
}
function stopDrive(){
 clearTimeout(syncTimer);connectId++;drive?.close();drive=null;driveEmail='';quotaText='';driveCache=new Map();dirty=false;syncing=false;driveState='';driveError='';lastSaved='';
}
async function disconnect(){
 stopDrive();savePref('provider','');channel?.postMessage('disconnect');
 await driveFolder(db,null);repaint();backup();
}
function requestSync(delay=1700){
 if(!drive||locked)return;
 dirty=true;repaint();clearTimeout(syncTimer);
 syncTimer=setTimeout(()=>void synchronize(),delay);
}
async function synchronize(manual=false){
 if(!drive||locked||syncing)return;
 if(writing||queued.size){if(!broken)requestSync(700);return}
 const io=drive,runId=connectId,localCache=driveCache;
 const guard=()=>{if(locked||drive!==io||connectId!==runId)throw new DOMException('Stopped','AbortError')};
 async function run(){
  guard();
  if(protectedDomain&&(!navigator.onLine||!await checkAccount()))throw Error('Waiting for a connection to verify your login.');
  guard();
  return exchange({merge:async incoming=>{
   guard();
   const merge=await mergeDisk(db,incoming);guard();
   if(merge.changes){
    channel?.postMessage('merged');
    await syncTabs();
    if(merge.conflicts)notify('Both edits were saved. Look for a recovered copy.');
   }
   return merge;
  }},io,localCache,checkDocument,guard);
 }
 driveState='Checking for changes…';driveError='';syncing=true;dirty=false;repaint();
 try{
  if(navigator.locks)await navigator.locks.request('pocket-drive-'+spaceId,run);
  else await run();
  guard();lastSaved=new Date().toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
  if(manual&&!dirty&&!modal.open)notify(io.kind==='web'?'Google Drive synced.':'Saved to the selected folder.');
 }catch(err){
  if(io!==drive||locked)return;
  if(err instanceof Reconnect||err.name==='NotAllowedError'||err.name==='NotFoundError'){
   stopDrive();driveError='Reconnect Google Drive to continue. Changes are saved locally.';
   if($('#drive-state'))backup();
  }else{
   driveError=err.name==='Error'?err.message:'Could not sync. Your notes are saved in this browser. Check the connection and retry.';
  }
  if(manual&&!modal.open)notify(driveError);
 }finally{
  if(io===drive){syncing=false;driveState='';if(dirty)requestSync(1200)}
  if(!locked)repaint();
 }
}
async function activate(io){
 drive=io;dirty=true;driveCache=new Map();savePref('provider',io.kind);driveError='';driveState='';
 if($('#drive-state'))backup();
 repaint();await synchronize(true);
}
async function folderConnect(){
 const id=++connectId;
 try{
  const handle=await window.showDirectoryPicker({id:'pocket-notes',mode:'readwrite'});
  if(id!==connectId||locked)return;
  if(handle.name!=='Pocket Notes')throw Error('Select the dedicated Pocket Notes folder inside your Google Drive.');
  if(await handle.requestPermission({mode:'readwrite'})!=='granted')throw new Reconnect('Folder permission is required for sync.');
  if(id!==connectId||locked)return;
  await verifyFolder(handle);
  await driveFolder(db,handle);
  if(id!==connectId||locked)return;
  modal.close();await activate(desktopDrive(handle));
 }catch(e){if(!locked&&id===connectId&&e.name!=='AbortError'){driveError=e.name==='Error'?e.message:'Select the original Pocket Notes folder in My Drive. It contains PocketNotes.json.';backup()}}
}
async function verifyDrive(){
 const id=++connectId;
 try{
  const auth=authorize(clientId());
  modal.close();driveState='Waiting for Google…';repaint();
  const io=await auth;
  if(locked||id!==connectId){io.close();return}
  const {email,quota}=await io.identity();
  if(locked||id!==connectId){io.close();return}
  if(await nameFor(email)!=='66c4d310f3b1490734281d859b69aa82f35255887adfd26cc56a5465c4c11d03'){
   io.close();throw Error('Choose the Google account that owns this notebook.');
  }
  if(locked||id!==connectId){io.close();return}
  driveEmail=email;quotaText=quota?.limit?sizeLabel(+quota.usage)+' of '+sizeLabel(+quota.limit)+' used across Google.':'';
  await activate(io);
 }catch(e){
  if(locked||id!==connectId)return;
  driveState='';driveError=e instanceof Reconnect||e.name==='Error'?e.message:'Google could not connect. Your local notebook is unchanged.';backup();
 }
}
function connectBox(){
 const web=protectedDomain&&isClient(clientId());
 const folder=desktopAvailable();
 box('Connect Google Drive',`<p>Merge this browser’s notes, photos, archive and trash with the same notebook on your other devices. Your local copy stays here.</p>
 ${web?'<p>Choose your personal Google account. Only Pocket Notes app data will be accessible. Reconnect after reloading or when Google access expires.</p>'+btn('google',icon('Cloud')+'Continue with Google','class="filled drive-start" disabled'):''}
 ${folder&&(!web||!WEB_CLIENT)?'<p>In Google Drive for desktop, choose the private <b>Pocket Notes</b> folder. The browser will read and write notebook files there. Keep the folder private.</p>'+btn('folderdrive',icon('Folder')+'Choose Drive folder','class="filled drive-start"'):''}
 ${!web&&!folder?'<p>Use your file picker to open a sync file from Drive. Save your changes back to your private Pocket Notes folder. This transfer is manual.</p>'+btn('import',icon('Upload')+'Open Drive file'):''}
 ${!WEB_CLIENT&&protectedDomain?'<details><summary>Web sync setup</summary><p>Connect directly after configuring Google Cloud for this website.</p>'+btn('client',icon('Settings')+'Web client settings')+'</details>':''}
 ${!web?'<div class="options manual">'+btn('portable',icon('Download')+'Save a sync file')+(folder?btn('import',icon('Upload')+'Open a sync file'):'')+'</div>':''}
 <p id="connect-message" role="status"></p>`);
 if(web){
  const google=$('dialog [data-act="google"]'),message=$('#connect-message');
  message.textContent='Loading Google sign-in…';
  loadIdentity().then(()=>{google.disabled=false;message.textContent=''}).catch(e=>{message.textContent=e.message});
 }
}
async function manualMerge(items){
 if(locked||writing||queued.size){notify('Wait for your local save to finish and try again.');return}
 try{
  const result=await mergeDisk(db,items);
  if(locked)return;
  if(result.changes){await syncTabs();channel?.postMessage('changed');requestSync();go('all')}
  notify(result.conflicts?'Merged with recovered copies.':result.changes?'Changes merged.':'Already up to date.');
 }catch{notify('Unable to merge. Your local notebook is safe.')}
}
async function portableSync(){
 if(locked||writing||queued.size){modal.close();notify('Wait for your local save to finish and try again.');return}
 try{
  const {data,changes}=await mergeDisk(db);
  if(locked)return;
  if(changes){await syncTabs();channel?.postMessage('merged')}
  const name=filename(data.device),json=JSON.stringify(data);
  const files=[new File([json],name,{type:'application/json'})];
  if(navigator.canShare?.({files})){
   try{await navigator.share({files,title:'Pocket Notes'})}
   catch(e){if(e.name!=='AbortError')saveFile(name,json)}
  }else saveFile(name,json);
  modal.close();
 }catch{modal.close();notify('Unable to export. Please try Download backup.')}
}
function clientSetup(){
 box('Google web sync',`<p>Use a Google Cloud web client with the Drive API enabled and this authorized JavaScript origin.</p><p><b>https://blog.kelvinw.app</b></p>
 <input aria-label="Public web client ID" type="text" name="client" placeholder="Web client ID" autocomplete="off" value="${escape(clientId())}">
 <p>Use only the public client ID ending in .apps.googleusercontent.com. Leave the field blank to reset it. Never enter a secret or password.</p>`,'Save',data=>{
  const id=data.get('client').trim();
  if(id&&!isClient(id)){
   const input=$('dialog input');input.setCustomValidity('Enter a Google web client ID.');input.reportValidity();input.oninput=()=>input.setCustomValidity('');return false;
  }
  savePref('clientId',id);connectBox();return false;
 });
}
async function resumeDrive(){
 const id=connectId;
 if(pref('provider')==='folder'&&desktopAvailable()){
  try{
   const handle=await driveFolder(db);
   if(handle&&await handle.queryPermission({mode:'readwrite'})==='granted'&&!locked&&id===connectId)await activate(desktopDrive(handle));
  }catch{driveError='Select your private folder to resume sync.'}
 }
 repaint();
}
function showStorage(){
 if(broken)void flush();
 backup();
}
async function backup(){
 box('Storage & backup',`<div class="drive-card"><strong>${icon('Cloud')} Google Drive</strong><span id="drive-state"></span><p id="drive-details" aria-live="polite"></p>
 ${drive?btn('syncnow',icon('RefreshCw',16)+'Sync now','class="filled"')+btn('disconnect','Disconnect','class="disconnect"'):btn('connect',icon('Cloud',17)+(pref('provider')?'Reconnect Drive':'Connect Google Drive'),'class="filled"')}</div>
 <div class="usage"><strong id="estimate" aria-live="polite">Checking browser storage…</strong>
 <progress id="meter" hidden aria-label="Estimated browser storage used"></progress>
 <span>Browser storage for this site. Up to 10 MB per image.</span></div>
 <div class="options">
 ${btn('export',icon('Download')+'Download backup')}
 ${btn('import',icon('Upload')+'Import backup')}
 </div><p>Keep backups private. Import adds copies. Back up before clearing browser data.</p>`);
 repaint();
 const label=$('#estimate'),bar=$('#meter');
 try{
  const result=await navigator.storage?.estimate?.();
  label.textContent=storageMessage(result);
  if(result?.quota>0&&Number.isFinite(result.usage)){bar.hidden=false;bar.max=result.quota;bar.value=result.usage}
 }catch{label.textContent=storageMessage()}
}

$('#source').onchange=async e=>{
 const file=e.target.files[0];e.target.value='';if(!file)return;
 try{
   const raw=JSON.parse(await file.text());
   if(locked)return;
   if(raw?.format===FORMAT){
    const data=validateSnapshot(raw,checkDocument);
    box('Merge sync file?',`<p>Merge changes from <b>${escape(file.name)}</b> into this notebook? This includes changes to Trash and deletions. Conflicting edits are kept as copies.</p>`,'Merge',()=>void manualMerge(data.items));
    return;
   }
   const incoming=imported(raw,rows);
   for(const n of incoming.filter(x=>x.kind==='note'))checkDocument(n.body);
   const num=incoming.filter(n=>n.kind==='note').length;
   box('Import backup?',`<p>Add ${num} notes from <b>${escape(file.name)}</b> as new copies?</p>`,'Import',()=>{
    rows.push(...incoming);incoming.forEach(queue);go('all');const first=incoming.find(n=>n.kind==='note'&&active(n));if(first)select(first.id);
    notify('Added '+num+' notes.');
   });
 }catch{box('Cannot import','<p>Choose a valid Pocket Notes JSON backup. Your existing notes are unchanged.</p>')}
};
function leave(){releaseDraft();app.classList.remove('in-note','focused');chosen='';draw(true)}
function toggleTrash(n){
 mutate({trash:!n.trash});notify(n.trash?'Moved to Trash':'Note restored');leave()
}
const commands={
 logout(){if(writing||queued.size){modal.close();notify('Save your changes before signing out.');return}channel?.postMessage('lock');lockPage();location.assign('/cdn-cgi/access/logout')},
 close:()=>modal.close(),new:create,scope:go,open:id=>select(id),
 clear(){query.value='';query.oninput()},
 menu(){drawNav();$('#nav').hidden=false;$('#nav').scrollTop=0;$('#browse').setAttribute('aria-expanded','true')},
 back(){app.classList.remove('in-note','focused');if(draft)leave()},
 expand(){app.classList.toggle('focused');const focus=app.classList.contains('focused');$('#expand').innerHTML=icon(focus?'Minimize2':'Maximize2');$('#expand').title=focus?'Show notes':'Focus mode';$('#expand').setAttribute('aria-label',$('#expand').title);requestAnimationFrame(resize)},
 folder(){folderBox()},editfolder:folderBox,
 removefolder(id){box('Remove folder?','<p>All notes in this folder will stay available without a folder.</p>','Remove',()=>{
   for(const n of notes().filter(n=>n.folder===id)){n.folder='';queue(n)}
   const f=findFolder(id);if(!f)return;queue({...f,remove:true});rows=rows.filter(x=>x.id!==id);go('all')
 },true)},
 sort(_,el){pop(el,[['updated','Last edited'],['created','Date created'],['title','Title A–Z']].map(([k,t])=>item(k,t,'',sort===k,()=>{sort=k;savePref('sort',k);drawList()})))},
 move(_,el){const n=current();if(!n||n.trash)return;pop(el,[{id:'',title:'Unfiled'},...folders()].map(f=>item(f.id,f.title,'Folder',n.folder===f.id,()=>{
  mutate({folder:f.id});if(!matches(n)){scope='all';query.value=''}draw();
 })))},
 tags(){
  const n=current();
  box('Edit tags',`<input type="text" name="labels" aria-label="Tags" maxlength="500" placeholder="Ideas, planning" value="${escape(n.tags.join(', '))}"><p>Separate tags with commas. Leave blank to clear them.</p>`,'Apply',data=>{
   const tags=[...new Set(data.get('labels').split(/[,，]/).map(s=>s.trim().replace(/^#+/,'').toLowerCase().slice(0,42)).filter(Boolean))];
   mutate({tags});if(!matches(n)){scope='all';query.value=''}draw();
  })
 },
 tagfilter:t=>go('#'+t),
 star(){const n=current();mutate({star:!n.star});if(!matches(n))leave()},
 format(_,el){
   const choices=['Paragraph','Heading 1','Heading 2','Heading 3'].map((name,i)=>item('h'+i,name,'',i?editor.isActive('heading',{level:i}):editor.isActive('paragraph'),()=>{const c=editor.chain().focus();i?c.setHeading({level:i}).run():c.setParagraph().run()}));
   for(const i of [1,2,3,4,6,7,10,11,12,15,16]){
    const [label,ic,mark]=actions[i];
    if($(`#tools [data-id="${i}"]`)?.offsetWidth)continue;
    choices.push(item('action'+i,label,ic,!!mark&&editor.isActive(mark),()=>style(i)));
   }
   pop(el,choices);
 },
 style,restore(){toggleTrash(current())},
 more(_,el){
  const n=current();
  const download=item('txt','Export text','Download',false,()=>saveFile((visibleTitle(n).replace(/[^\p{L}\d -]/gu,'').slice(0,80)||'Note')+'.txt',(n.title.trim()?n.title+'\n\n':'')+editor.getText(),'text/plain;charset=utf-8'));
  pop(el,n.trash?[
    item('restore','Restore note','RotateCcw',false,()=>toggleTrash(n)),download,
    item('remove','Delete forever','Trash2',false,()=>box('Delete forever?',`<p>“${escape(visibleTitle(n))}” will be removed from this notebook and its synced devices. Earlier backups may retain a copy.</p>`,'Delete',()=>{
      queue({...n,remove:true});rows=rows.filter(x=>x.id!==n.id);leave()
    },true),true)
  ]:[
   item('folder','Move to folder','FolderInput',false,()=>commands.move('',el)),
   item('tags',n.tags.length?'Edit tags':'Add tags','Tags',false,()=>commands.tags()),
   !draft&&!n.archive&&item('pin',n.pin?'Unpin note':'Pin note',n.pin?'PinOff':'Pin',false,()=>mutate({pin:!n.pin})),
   !draft&&item('copy','Duplicate note','Copy',false,()=>{
     const d={...n,id:uid(),title:visibleTitle(n).slice(0,690)+' (copy)',rev:0,example:false,created:Date.now(),updated:Date.now()};
     rows.push(d);queue(d);query.value='';if(scope==='examples')scope='all';select(d.id);
   }),!draft&&download,
   !draft&&item('archive',n.archive?'Unarchive':'Archive',n.archive?'ArchiveRestore':'Archive',false,()=>{mutate({archive:!n.archive});leave()}),
   !draft&&item('trash','Move to Trash','Trash2',false,()=>toggleTrash(n),true)
  ]);
 },
 option:id=>handler(id),settings:options,
 backup:showStorage,connect:connectBox,portable:portableSync,client:clientSetup,google:verifyDrive,folderdrive:folderConnect,
 syncnow(){void synchronize(true)},disconnect,
 
 export(){if(!notes().some(n=>!n.example)){modal.close();notify('Write a note first to download a backup.');return}saveFile('pocket-notes-'+new Date().toISOString().slice(0,10)+'.json',JSON.stringify(backupData(rows)));modal.close()},
 import(){modal.close();$('#source').click()},
 theme(){const on=document.documentElement.classList.toggle('night');savePref('theme',on?'dark':'light');options()}
};
document.addEventListener('click',ev=>{
 const el=ev.target.closest('button[data-act]');
 if(ev.target===modal)modal.close();
 if(!el||el.disabled){if(!ev.target.closest('#nav'))hide();return}
 if(locked||!db)return;
 const {act,id}=el.dataset;
 if(act==='menu'&&!$('#nav').hidden){closeNav();return}
 hide();
 commands[act]?.(id,el)
});
window.addEventListener('resize',()=>{resize();hide()});
$('#scroll').addEventListener('click',e=>{
 if([$('#scroll'),document.querySelector('article')].includes(e.target)&&editor?.isEditable)editor.commands.focus('end');
});
document.fonts.ready.then(resize);
document.addEventListener('keydown',e=>{
 if(locked||modal.open||!db||e.isComposing)return;
 if(e.key==='Escape'){
  if(!popup.hidden)hide();else if(!$('#nav').hidden)closeNav();else if(app.classList.contains('focused'))commands.expand();
  else if(query.value)commands.clear();
 }
 if(e.altKey&&!e.ctrlKey&&!e.metaKey&&e.key.toLowerCase()==='n'){e.preventDefault();hide();create();return}
 if(e.key==='/'&&!e.target.closest('input,textarea,[contenteditable=true]')){
   e.preventDefault();if(app.classList.contains('focused'))commands.expand();commands.back();query.focus();query.select();
 }
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){
   e.preventDefault();void flush();if(!broken&&!writing&&!queued.size)notify(draft?'Start typing to save your note.':'Saved in this browser.');
 }
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&editor?.isFocused){e.preventDefault();linkBox()}
});
async function start(){
 try{
  try{account=await session()}catch{lockPage();return}
  spaceId=await nameFor(account);sort=pref('sort','updated');
  channel=typeof BroadcastChannel==='function'?new BroadcastChannel('pocket-notes-web-v1:'+spaceId):null;
  if(channel)channel.onmessage=e=>{
   if(e.data==='lock')return lockPage();
   if(e.data==='disconnect'){stopDrive();if($('#drive-state'))backup();else repaint();return}
   if(e.data==='changed')requestSync();
   void syncTabs();
  };
  if(protectedDomain){
    window.addEventListener('pageshow',e=>{if(e.persisted)checkAccount()});
    document.addEventListener('visibilitychange',async()=>{if(document.hidden){app.style.visibility='hidden';modal.style.visibility='hidden';hide()}else{await checkAccount();app.style.visibility='';modal.style.visibility='';if(drive)void synchronize()}});
    setInterval(()=>{if(!document.hidden)checkAccount()},240000);
  }
  db=await openDisk('pocket-notes-web-1:'+spaceId);rows=await readAll(db);chosen=pref('last');
  if(pref('theme')==='dark')document.documentElement.classList.add('night');
  app.hidden=false;draw(true);$('#start').hidden=true;
  if(draft&&matchMedia('(min-width:761px)').matches)editor?.commands.focus('start');
  void resumeDrive();
  window.addEventListener('online',()=>void synchronize());
  setInterval(()=>{if(!document.hidden&&!dirty&&!locked&&drive)void synchronize()},45000);
 }catch(error){
  app.hidden=true;$('#start').hidden=false;
  $('#start').innerHTML='<h2>Cannot open the notebook</h2><p>Allow browser storage for this page and try again. Your browser may have restricted storage in a private window.</p><button class="filled">Try again</button>';
  $('#start button').onclick=()=>location.reload();
  console.error(error);
 }
}
start();
