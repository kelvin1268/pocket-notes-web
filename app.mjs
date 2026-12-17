import {Editor} from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import {TaskList,TaskItem} from '@tiptap/extension-list';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import Highlight from '@tiptap/extension-highlight';
import {createElement,Plus,Menu,FileText,ChevronRight,ChevronLeft,ChevronDown,Search,Settings,Star,Pin,PinOff,Folder,FolderPlus,Trash2,ArrowDownWideNarrow,HardDrive,SquarePen,Maximize2,Minimize2,Ellipsis,Check,CheckCheck,Calendar,Tags,X,Undo2,Redo2,Bold,Italic,Underline,Strikethrough,Highlighter,List,ListOrdered,ListChecks,Quote,Code2,Link2,Image as Picture,Download,Upload,Copy,RotateCcw,Sun,Moon,NotebookPen,FolderInput,PenLine,Archive,ArchiveRestore,TriangleAlert,Hash} from 'lucide';
import {readAll,openDisk,commit} from './disk.mjs';
import {tones,note,readable,folder,uid,imported,validImage} from './model.mjs';
const icons={Plus,Menu,FileText,ChevronRight,ChevronLeft,ChevronDown,Search,Settings,Star,Pin,PinOff,Folder,FolderPlus,Trash2,ArrowDownWideNarrow,HardDrive,SquarePen,Maximize2,Minimize2,Ellipsis,Check,CheckCheck,Calendar,Tags,X,Undo2,Redo2,Bold,Italic,Underline,Strikethrough,Highlighter,List,ListOrdered,ListChecks,Quote,Code2,Link2,Picture,Download,Upload,Copy,RotateCcw,Sun,Moon,NotebookPen,FolderInput,PenLine,Archive,ArchiveRestore,TriangleAlert,Hash};
const $=q=>document.querySelector(q);
const icon=(name,size=18)=>createElement(icons[name],{width:size,height:size,'stroke-width':1.8,'aria-hidden':'true'}).outerHTML;
document.querySelectorAll('[data-icon]').forEach(x=>x.outerHTML=icon(x.dataset.icon,19));
const escape=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const visibleTitle=n=>n.title.trim()||'Untitled';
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
 locked=true;modal.close();hide();app.hidden=true;editor?.destroy();editor=null;
 $('#start').hidden=false;
 $('#start').innerHTML='<h2>Sign in to Pocket Notes</h2><p>Please verify your email to reopen your notebook.</p><a class="filled" style="display:inline-flex;align-items:center" href="./">Sign in</a>';
}
async function checkAccount(){
 if(!protectedDomain||locked||!account)return;
 try{if(await session()!==account)lockPage()}catch{lockPage()}
}
const pref=(key,fallback='')=>{try{return localStorage.getItem('pocket-web:'+spaceId+':'+key)??fallback}catch{return fallback}};
const savePref=(key,v)=>{try{localStorage.setItem('pocket-web:'+spaceId+':'+key,v)}catch{}};
const app=$('#app'),title=$('#title'),query=$('#query'),popup=$('#popup'),modal=$('#dialog');
let db,rows=[],scope='all',chosen='',editor,sort=pref('sort','updated'),messageTimer,writing=false,queued=new Map(),seq=0,broken=false;

const current=()=>rows.find(n=>n.id===chosen);
const folders=()=>rows.filter(n=>n.kind==='folder').sort((a,b)=>a.title.localeCompare(b.title));
const notes=()=>rows.filter(n=>n.kind==='note');
const findFolder=f=>folders().find(d=>d.id===f);
const labels={all:'All notes',star:'Favorites',archive:'Archive',trash:'Trash'};
const label=()=>labels[scope]||findFolder(scope)?.title||scope;
const active=n=>!n.trash&&!n.archive;
const matches=n=>scope==='trash'?n.trash:scope==='archive'?n.archive&&!n.trash:active(n)&&(scope==='all'||scope==='star'&&n.star||scope===n.folder||scope.startsWith('#')&&n.tags.includes(scope.slice(1)));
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
 target.innerHTML=broken?icon('TriangleAlert')+'Retry save':queued.size||writing?icon('HardDrive')+'Saving…':icon('CheckCheck',17)+'<span>Saved on device</span>';
 target.classList.toggle('error',broken);
 target.title=broken?'Storage error. Retry save or export a backup.':'Saved in this browser. Click for backup options.';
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
   channel?.postMessage('changed');
  }
 }catch(err){
   broken=true;notify('Storage unavailable. Export a backup before closing this page.');
 }finally{writing=false;status()}
}
async function syncTabs(){
 if(locked||writing||queued.size||!db)return;
 const at=seq,latest=await readAll(db);
 if(at!==seq||queued.size)return;
 const old=current();rows=latest;
 draw(old?.rev!==current()?.rev||!current());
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
  const group=n.pin&&!n.trash&&!n.archive?'Pinned':query.value?'Results':scope==='trash'?'Deleted':scope==='archive'?'Archived':sort==='title'?'By title':'Recent';
  const hd=previous===group?'':`<h3>${group==='Pinned'?icon('Pin',14):''}${group}</h3>`;previous=group;
  const f=findFolder(n.folder);
  return hd+btn('open',`<strong><span>${escape(visibleTitle(n))}</span>${n.star?icon('Star',15):''}</strong>
    <span class="preview">${escape(readable(n.body).slice(0,170)||'No additional text')}</span>
    <small>${dateShort(n.updated)}${f?`<b></b>${dot(f)}<span>${escape(f.title)}</span>`:''}</small>`,`data-id="${n.id}" class="previewRow ${n.id===chosen?'here':''}"`);
 }).join('')||`<div class="none">${query.value?'No results':scope==='trash'?'Trash is empty':'No notes here yet'}${query.value?btn('clear','Clear search'):btn('new','New note')}</div>`;
}
function drawMeta(n){
 const f=findFolder(n.folder);
 $('#crumb').innerHTML=folderSymbol(f)+`<span>${escape(f?.title||'Unfiled')}</span>`+icon('ChevronDown',14);
 $('#crumb').disabled=!!n.trash;
 $('#star').hidden=!!n.trash;
 $('#star').title=n.star?'Remove favorite':'Add favorite';
 $('#star').setAttribute('aria-label',$('#star').title);
 $('#star').classList.toggle('gold',n.star);
 $('#star').innerHTML=icon('Star',20);
 $('#meta').innerHTML=`<span>${icon('Calendar',15)}${new Date(n.created).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}</span>`+
 n.tags.map((t,i)=>btn('tagfilter','#'+escape(t),`class="label c${i%3}" data-id="${escape(t)}"`)).join('')+(n.trash?'':btn('tags',icon('Plus',14)+(n.tags.length?'':'Add tags'),'class="tagbtn" aria-label="Edit tags" title="Edit tags"'));
 $('#tools').hidden=!!n.trash;
 $('#trashBanner').hidden=!n.trash;
 title.readOnly=!!n.trash;
}
function resize(){title.style.height='auto';if(title.clientWidth)title.style.height=title.scrollHeight+'px'}
function wordCount(){
 if(!editor)return;
 let v=editor.getText();let words=v.match(/[\u3400-\u9fff]|[^\s\u3400-\u9fff]+/gu)?.length||0;
 $('#words').textContent=words+' words   ·   '+v.length+' characters';
}
function mutate(changes,stamp=false){
 const n=current();if(!n)return;
 Object.assign(n,changes,{example:false});if(stamp)n.updated=Date.now();
 queue(n);drawList();if(!stamp){drawNav();drawMeta(n)}
}
function draw(reload=false){
 drawNav();const items=filtered();
 if(!current()||!matches(current())){chosen=items[0]?.id||'';reload=true}
 drawList();status();
 const n=current();
 $('#empty').hidden=!!n;
 for(const el of [$('#scroll'),$('.bar'),$('#tools'),$('#trashBanner')])el.hidden=!n;
 if(!n){
   editor?.destroy();editor=null;
   app.classList.remove('in-note','focused');
   $('#empty').innerHTML=icon('NotebookPen',36)+`<h2>${query.value?'No matching notes':'Ready for a new note?'}</h2>`+btn(query.value?'clear':'new',query.value?'Clear search':'New note','class="filled"');
   return;
 }
 savePref('last',n.id);drawMeta(n);
 if(reload||!editor){
   title.value=n.title;
   openEditor(n);
   $('#scroll').scrollTop=0;resize();requestAnimationFrame(resize);
 }
}
function go(s){
 scope=s;query.value='';chosen='';app.classList.remove('drawer','focused','in-note');$('#list').scrollTop=0;
 draw(true)
}
function select(id,focus=false){
 chosen=id;app.classList.remove('drawer');app.classList.add('in-note');draw(true);
 if(focus)title.focus()
}
function create(){
 const row=note(findFolder(scope)?.id||'');
 if(scope==='star')row.star=true;
 if(scope.startsWith('#'))row.tags=[scope.slice(1)];
 if(scope==='trash'||scope==='archive')scope='all';
 rows.push(row);query.value='';queue(row);select(row.id,true);
 $('#list .here')?.scrollIntoView({block:'nearest'});
}
const pic=Image.extend({
 parseHTML(){return [{tag:'img[src]',getAttrs:el=>validImage(el.getAttribute('src'))?{src:el.getAttribute('src'),alt:el.alt}:false}]},
 renderHTML({HTMLAttributes:a}){return ['img',{src:a.src==='lake.webp'?LAKE:validImage(a.src)?a.src:'',alt:a.alt||'',draggable:'true'}]}
}).configure({allowBase64:true});
async function imageIn(f){
 const target=editor;if(!target?.isEditable)return;
 if(!['image/png','image/jpeg','image/webp','image/gif'].includes(f.type)||f.size>10485760)return notify('Choose a PNG, JPEG, GIF or WebP under 10 MB.');
 const reader=new FileReader();
 reader.onload=()=>{if(editor===target&&target.isEditable)target.chain().focus().setImage({src:reader.result,alt:f.name}).run()};
 reader.onerror=()=>notify('Could not read the image.');reader.readAsDataURL(f);
}
function openEditor(n){
 editor?.destroy();$('#body').replaceChildren();
 editor=new Editor({
  element:$('#body'),editable:!n.trash,
  extensions:[StarterKit.configure({heading:{levels:[1,2,3]},link:{openOnClick:false,defaultProtocol:'https'}}),TaskList,TaskItem.configure({nested:true}),Highlight,Placeholder.configure({placeholder:'Start writing…'}),pic],
  content:n.body,
  editorProps:{
    attributes:{'aria-label':'Note body',role:'textbox','aria-multiline':'true',spellcheck:'true'},
    handlePaste(_,ev){const img=ev.clipboardData?.files[0];if(img?.type.startsWith('image/')){imageIn(img);return true}return false},
    handleDrop(_,ev,_s,moved){const img=ev.dataTransfer?.files[0];if(!moved&&img){imageIn(img);return true}return false},
    handleClick(_,pos,ev){const a=ev.target.closest('a');if(a&&(ev.ctrlKey||ev.metaKey)&&/^(https?:|mailto:)/.test(a.href)){window.open(a.href,'_blank','noopener,noreferrer');return true}return false}
  },
  onUpdate({editor:e}){if(e!==editor||n.trash)return;mutate({body:e.getJSON()},true);wordCount()},
  onTransaction({editor:e}){if(e===editor)reflect()}
 });
 wordCount();reflect();
}
const actions=[
 ['Bold','Bold','bold','toggleBold'],['Italic','Italic','italic','toggleItalic'],['Underline','Underline','underline','toggleUnderline'],
 ['Strikethrough','Strikethrough','strike','toggleStrike'],['Highlight','Highlighter','highlight','toggleHighlight'],null,
 ['Bulleted list','List','bulletList','toggleBulletList'],['Numbered list','ListOrdered','orderedList','toggleOrderedList'],['Checklist','ListChecks','taskList','toggleTaskList'],null,
 ['Quote','Quote','blockquote','toggleBlockquote'],['Code block','Code2','codeBlock','toggleCodeBlock'],['Link','Link2','link','link'],['Insert image','Picture','','image'],null,['Undo','Undo2','','undo'],['Redo','Redo2','','redo']
];
$('#tools').innerHTML=btn('format','Paragraph','id="format"')+'<span class="line"></span>'+actions.map((t,i)=>t?btn('style',icon(t[1]),`title="${t[0]}" aria-label="${t[0]}" data-id="${i}"`):'<span class="line"></span>').join('');
function reflect(){
 if(!editor)return;
 const h=[1,2,3].find(i=>editor.isActive('heading',{level:i}));
 $('#format').innerHTML=(h?'Heading '+h:'Paragraph')+icon('ChevronDown',14);
 $('#tools').querySelectorAll('[data-id]').forEach(el=>{
  const t=actions[el.dataset.id];
  el.classList.toggle('on',!!t[2]&&editor.isActive(t[2]));
  if(t[3]==='undo'||t[3]==='redo')el.disabled=!editor.can()[t[3]]();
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
query.oninput=()=>{chosen='';draw(true);$('#list').scrollTop=0};
query.onkeydown=e=>{if(e.key==='Enter'&&filtered().length)select(filtered()[0].id)};
$('#photo').onchange=e=>{if(e.target.files[0])imageIn(e.target.files[0]);e.target.value=''};
let handler=()=>{};
function hide(){popup.hidden=true;popup.innerHTML=''}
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
 const n=current();const dark=document.documentElement.classList.contains('night');
 box('Settings',`${account?'<p>Signed in as <b>'+escape(account)+'</b></p>':''}<p>Notes and photos are stored in this browser on this device. Anyone using this browser profile can open them. Export a backup before clearing site data or switching devices.</p><div class="options">
 ${btn('backup',icon('HardDrive')+'Back up or import')}
 ${account?btn('logout',icon('ChevronRight')+'Sign out'):''}
 ${btn('theme',icon(dark?'Sun':'Moon')+(dark?'Use light mode':'Use dark mode'))}
 ${notes().some(x=>x.example&&!x.trash)?btn('samples',icon('Trash2')+'Clear untouched examples'):''}
 </div><p>Press / to search, Ctrl or ⌘ + S to save, and Ctrl or ⌘ + K to add a link while editing.</p>`);
}
function backup(){
 box('Back up or import',`<p>Download a copy for another browser or device. The JSON file includes notes, images, folders and Trash. Keep it private.</p><div class="options">
 ${btn('export',icon('Download')+'Download backup')}
 ${btn('import',icon('Upload')+'Import backup')}
 </div><p>Import adds copies alongside existing notes. It never replaces them.</p>`);
}
$('#source').onchange=async e=>{
 const file=e.target.files[0];e.target.value='';if(!file)return;
 try{
   const incoming=imported(JSON.parse(await file.text()));
   for(const n of incoming.filter(x=>x.kind==='note'))if(editor)editor.schema.nodeFromJSON(n.body).check();
   const num=incoming.filter(n=>n.kind==='note').length;
   box('Import backup?',`<p>Add ${num} notes from <b>${escape(file.name)}</b> as new copies?</p>`,'Import',()=>{
    rows.push(...incoming);incoming.forEach(queue);go('all');const first=incoming.find(n=>n.kind==='note'&&active(n));if(first)select(first.id);
    notify('Added '+num+' notes.');
   });
 }catch{box('Cannot import','<p>Choose a valid Pocket Notes JSON backup. Your existing notes are unchanged.</p>')}
};
function leave(){app.classList.remove('in-note','focused');chosen='';draw(true)}
function toggleTrash(n){
 mutate({trash:!n.trash});notify(n.trash?'Moved to Trash':'Note restored');leave()
}
const commands={
 logout(){if(writing||queued.size){modal.close();notify('Save your changes before signing out.');return}channel?.postMessage('lock');lockPage();location.assign('/cdn-cgi/access/logout')},
 close:()=>modal.close(),new:create,scope:go,open:id=>select(id),
 clear(){query.value='';query.oninput()},
 menu(){app.classList.toggle('drawer')},
 back(){app.classList.remove('in-note','focused')},
 expand(){app.classList.toggle('focused');$('#expand').innerHTML=icon(app.classList.contains('focused')?'Minimize2':'Maximize2');requestAnimationFrame(resize)},
 folder(){folderBox()},editfolder:folderBox,
 removefolder(id){box('Remove folder?','<p>All notes in this folder will stay available without a folder.</p>','Remove',()=>{
   for(const n of notes().filter(n=>n.folder===id)){n.folder='';queue(n)}
   const f=findFolder(id);queue({...f,remove:true});rows=rows.filter(x=>x.id!==id);go('all')
 },true)},
 sort(_,el){pop(el,[['updated','Last edited'],['created','Date created'],['title','Title A–Z']].map(([k,t])=>item(k,t,'',sort===k,()=>{sort=k;savePref('sort',k);drawList()})))},
 move(_,el){const n=current();pop(el,[{id:'',title:'Unfiled'},...folders()].map(f=>item(f.id,f.title,'Folder',n.folder===f.id,()=>{
  mutate({folder:f.id});if(!matches(n)){scope='all';query.value=''}draw();
 })))},
 tags(){
  const n=current();
  box('Edit tags',`<input type="text" name="labels" aria-label="Tags" maxlength="500" placeholder="Ideas, planning" value="${escape(n.tags.join(', '))}"><p>Separate tags with commas. Leave blank to clear them.</p>`,'Apply',data=>{
   const tags=[...new Set(data.get('labels').split(/[,，]/).map(s=>s.trim().replace(/^#+/,'').toLowerCase().slice(0,42)).filter(Boolean))];
   mutate({tags});if(!matches(n))scope='all';draw();
  })
 },
 tagfilter:t=>go('#'+t),
 star(){const n=current();mutate({star:!n.star});if(!matches(n))leave()},
 format(_,el){pop(el,['Paragraph','Heading 1','Heading 2','Heading 3'].map((name,i)=>item(i,name,'',i?editor.isActive('heading',{level:i}):editor.isActive('paragraph'),()=>{const c=editor.chain().focus();i?c.setHeading({level:i}).run():c.setParagraph().run()})))},
 style,restore(){toggleTrash(current())},
 more(_,el){
  const n=current();
  const download=item('txt','Export text','Download',false,()=>saveFile((visibleTitle(n).replace(/[^\p{L}\d -]/gu,'').slice(0,80)||'Note')+'.txt',visibleTitle(n)+'\n\n'+editor.getText(),'text/plain;charset=utf-8'));
  pop(el,n.trash?[
    item('restore','Restore note','RotateCcw',false,()=>toggleTrash(n)),download,
    item('remove','Delete forever','Trash2',false,()=>box('Delete forever?',`<p>“${escape(visibleTitle(n))}” will be permanently deleted from this device.</p>`,'Delete',()=>{
      queue({...n,remove:true});rows=rows.filter(x=>x.id!==n.id);leave()
    },true),true)
  ]:[
   !n.archive&&item('pin',n.pin?'Unpin note':'Pin note',n.pin?'PinOff':'Pin',false,()=>mutate({pin:!n.pin})),
   item('copy','Duplicate note','Copy',false,()=>{
     const d={...n,id:uid(),title:visibleTitle(n)+' (copy)',rev:0,example:false,created:Date.now(),updated:Date.now()};
     rows.push(d);queue(d);query.value='';select(d.id);
   }),download,
   item('archive',n.archive?'Unarchive':'Archive',n.archive?'ArchiveRestore':'Archive',false,()=>{mutate({archive:!n.archive});leave()}),
   item('trash','Move to Trash','Trash2',false,()=>toggleTrash(n),true)
  ]);
 },
 option:id=>handler(id),settings:options,
 backup(){if(broken){void flush()}backup()},
 export(){saveFile('pocket-notes-'+new Date().toISOString().slice(0,10)+'.json',JSON.stringify({format:'pocket-notes-1',items:rows}));modal.close()},
 import(){$('#source').click()},
 theme(){const on=document.documentElement.classList.toggle('night');savePref('theme',on?'dark':'light');options()},
 samples(){box('Clear examples?','<p>Only untouched examples will move to Trash. Your own notes will stay here.</p>','Move to Trash',()=>{
  notes().filter(i=>i.example&&!i.trash).forEach(n=>{n.trash=true;queue(n)});go('all')
 })}
};
document.addEventListener('click',ev=>{
 const el=ev.target.closest('button[data-act]');
 if(ev.target===modal)modal.close();
 if(!el||el.disabled){hide();return}
 const {act,id}=el.dataset;
 hide();
 commands[act]?.(id,el)
});
window.addEventListener('resize',()=>{resize();hide()});
document.fonts.ready.then(resize);
document.addEventListener('keydown',e=>{
 if(locked||modal.open||!db||e.isComposing)return;
 if(e.key==='Escape'){
  if(!popup.hidden)hide();else if(app.classList.contains('drawer'))app.classList.remove('drawer');else if(app.classList.contains('focused'))commands.expand();
  else if(query.value)commands.clear();
 }
 if(e.key==='/'&&!e.target.closest('input,textarea,[contenteditable=true]')){
   e.preventDefault();commands.back();query.focus();query.select();
 }
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){
   e.preventDefault();void flush();if(!broken&&!writing&&!queued.size)notify('Saved on this device.');
 }
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&editor?.isFocused){e.preventDefault();linkBox()}
});
async function start(){
 try{
  try{account=await session()}catch{lockPage();return}
  spaceId=await nameFor(account);
  channel=typeof BroadcastChannel==='function'?new BroadcastChannel('pocket-notes-web-v1:'+spaceId):null;
  if(channel)channel.onmessage=e=>e.data==='lock'?lockPage():syncTabs();
  if(protectedDomain){
    window.addEventListener('pageshow',e=>{if(e.persisted)checkAccount()});
    document.addEventListener('visibilitychange',async()=>{if(document.hidden){app.style.visibility='hidden';hide();modal.close()}else{await checkAccount();app.style.visibility=''}});
    setInterval(()=>{if(!document.hidden)checkAccount()},240000);
  }
  db=await openDisk('pocket-notes-web-1:'+spaceId);rows=await readAll(db);chosen=pref('last');
  if(pref('theme')==='dark')document.documentElement.classList.add('night');
  app.hidden=false;draw(true);$('#start').hidden=true;
 }catch(error){
  app.hidden=true;$('#start').hidden=false;
  $('#start').innerHTML='<h2>Cannot open the notebook</h2><p>Allow browser storage for this page and try again. Your browser may have restricted storage in a private window.</p><button class="filled">Try again</button>';
  $('#start button').onclick=()=>location.reload();
  console.error(error);
 }
}
start();
