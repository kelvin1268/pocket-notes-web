import {isSyncName} from './sync.mjs';

const API='https://www.googleapis.com';
const SCOPE='https://www.googleapis.com/auth/drive.appdata';
// A public OAuth web client restricted to the notebook's HTTPS origin.
export const WEB_CLIENT='192579746753-n4fcfpgqq74omolnni18hsvlt89urpm8.apps.googleusercontent.com';
export const isClient=id=>/^[0-9]{5,32}-[a-z0-9_-]{8,100}\.apps\.googleusercontent\.com$/i.test(id);
export class Reconnect extends Error{}
let script;
export function loadIdentity(){
 if(window.google?.accounts?.oauth2)return Promise.resolve();
 if(script)return script;
 script=new Promise((resolve,reject)=>{
  const tag=document.createElement('script');
  tag.src='https://accounts.google.com/gsi/client';
  tag.async=true;
  const timer=setTimeout(()=>failed(),16000);
  const failed=()=>{
   clearTimeout(timer);script=null;tag.remove();reject(Error('Google sign-in did not load. Check the connection and try again.'));
  };
  tag.onerror=failed;
  tag.onload=()=>{clearTimeout(timer);if(window.google?.accounts?.oauth2)resolve();else failed()};
  document.head.append(tag);
 });
 return script;
}
export function authorize(client){
 if(!isClient(client)||location.origin!=='https://blog.kelvinw.app')throw Error('Use the notebook website to connect Google Drive.');
 const oauth=window.google.accounts.oauth2;
 return new Promise((resolve,reject)=>{
  const done=setTimeout(()=>reject(new Reconnect('Google sign-in timed out.')),150000);
  const stop=()=>{clearTimeout(done);reject(new Reconnect('Google Drive was not connected.'))};
  const tokenClient=oauth.initTokenClient({
   client_id:client,scope:SCOPE,include_granted_scopes:false,error_callback:stop,
   callback:result=>{
    clearTimeout(done);
    if(result.error||!result.access_token||!oauth.hasGrantedAllScopes(result,SCOPE))return stop();
    resolve(webDrive(result.access_token,Number(result.expires_in)));
   }
  });
  tokenClient.requestAccessToken({prompt:'select_account'});
 });
}
export function webDrive(token,seconds,send=fetch){
 const expires=Date.now()+1000*(seconds||3600)-15000;
 const controller=new AbortController();
 let checkedUpload=false;
 async function request(url,params={}){
  const u=new URL(url,API);
  if(u.origin!==API||!/^\/(upload\/)?drive\/v3\//.test(u.pathname))throw Error('Unexpected Google Drive address.');
  if(Date.now()>expires||!token)throw new Reconnect('Reconnect Google Drive to resume sync.');
  const result=await send(u.href,{...params,mode:'cors',credentials:'omit',cache:'no-store',redirect:'error',
   signal:AbortSignal.any([controller.signal,AbortSignal.timeout(90000)]),
   headers:{...params.headers,Authorization:'Bearer '+token}});
  if(result.status===401)throw new Reconnect('Reconnect Google Drive to resume sync.');
  if(result.status===403||result.status===507)throw Error('Google Drive refused the request. Check access and free space.');
  if(!result.ok)throw Error('Google Drive could not sync ('+result.status+'). Please retry.');
  return result;
 }
 return {
  expires,kind:'web',close(){token='';controller.abort()},
  async identity(){
   const data=await (await request('/drive/v3/about?fields=user(emailAddress),storageQuota(limit,usage)')).json();
   if(!data.user?.emailAddress)throw Error('Google did not confirm the Drive owner.');
   return {email:data.user.emailAddress.trim().toLowerCase(),quota:data.storageQuota};
  },
  async list(){
   const files=[];
   const params=new URLSearchParams({spaces:'appDataFolder',q:"trashed = false and name contains 'pocket-v1-'",fields:'nextPageToken,files(id,name,version)',pageSize:'100'});
   do{
    const page=await (await request('/drive/v3/files?'+params)).json();
    files.push(...(page.files||[]).filter(f=>isSyncName(f.name)));
    if(!page.nextPageToken)break;
    params.set('pageToken',page.nextPageToken);
   }while(true);
   return files;
  },
  async read(f){return (await request('/drive/v3/files/'+encodeURIComponent(f.id)+'?alt=media')).json()},
  async write(name,json,old){
   // Resumable upload protocol also handles notes containing large images.
   const body=new Blob([json],{type:'application/json'});
   const info=old?{name}:{name,parents:['appDataFolder'],mimeType:'application/json'};
   const init=await request('/upload/drive/v3/files'+(old?'/'+encodeURIComponent(old.id):'')+'?uploadType=resumable&fields=id,name,version',{
    method:old?'PATCH':'POST',headers:{'Content-Type':'application/json; charset=UTF-8','X-Upload-Content-Type':'application/json','X-Upload-Content-Length':String(body.size)},body:JSON.stringify(info)
   });
   const loc=init.headers.get('Location');
   if(!loc)throw Error('Google Drive did not start the upload.');
   const saved=await (await request(loc,{method:'PUT',body})).json();
   if(!saved.id||!saved.version||saved.name!==name)throw Error('Google Drive did not confirm the save.');
   // Confirm the first upload through the read path before showing success.
   if(!checkedUpload){
    const readback=await request('/drive/v3/files/'+encodeURIComponent(saved.id)+'?alt=media');
    if(await readback.text()!==json)throw Error('The saved Drive copy could not be verified. Your local notebook is safe.');
    checkedUpload=true;
   }
   return saved;
  }
 };
}
// A private folder mirrored by Drive for desktop works without a web OAuth client.
// The browser can confirm only the local file write, not the desktop client's upload.
export async function verifyFolder(handle){
 const file=await (await handle.getFileHandle('PocketNotes.json')).getFile();
 if(file.size>4096)throw Error('This is not the configured Pocket Notes folder.');
 const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
 const hex=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
 if(hex!=='9b395a2b6d7c96a4425403ab31722ffe3f9e8bedc418fbac7c56f4a5d6888538')throw Error('Choose the original Pocket Notes folder in your Google Drive.');
}
export function desktopDrive(handle){
 let closed=false;
 const guard=()=>{if(closed)throw new DOMException('Disconnected','AbortError')};
 async function version(f){
  const file=await f.getFile();
  return {id:f.name,name:f.name,version:String(file.lastModified)+'-'+file.size};
 }
 return {
  kind:'folder',close(){closed=true},
  async list(){
   guard();
   if(await handle.queryPermission({mode:'readwrite'})!=='granted')throw new Reconnect('Choose your Google Drive folder again.');
   await verifyFolder(handle);
   const files=[];
   for await(const f of handle.values())if(f.kind==='file'&&isSyncName(f.name)&&(await f.getFile()).size>0)files.push(await version(f));
   return files;
  },
  async read(entry){
   guard();
   const file=await (await handle.getFileHandle(entry.name)).getFile();
   return JSON.parse(await file.text());
  },
  async write(name,json,previous){
   guard();
   if(!isSyncName(name))throw Error('Invalid sync filename.');
   await verifyFolder(handle);
   const f=await handle.getFileHandle(name,{create:true});
   const before=await version(f);
   if(previous&&before.version!==previous.version)throw Error('This file has changed. Retry sync.');
   if(!previous&&(await f.getFile()).size>0)throw Error('A new file was found. Retry sync.');
   const writer=await f.createWritable();
   try{guard();await writer.write(json);guard();await writer.close()}
   catch(e){await writer.abort().catch(()=>{});throw e}
   return version(f);
  }
 };
}
