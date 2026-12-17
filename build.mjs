import {build} from 'esbuild';
import {readFile,writeFile,readdir} from 'node:fs/promises';
const load=f=>readFile(f,'utf8');
const data=async(f,m)=>'data:'+m+';base64,'+(await readFile(f)).toString('base64');
const [shell,style,icon,art,inter,lora]=await Promise.all([
 load('shell.html'),load('ui.css'),data('pocket.svg','image/svg+xml'),data('lake.webp','image/webp'),
 ...['inter','lora'].map(f=>data('node_modules/@fontsource-variable/'+f+'/files/'+f+'-latin-wght-normal.woff2','font/woff2'))
]);
const result=await build({entryPoints:['app.mjs'],bundle:true,format:'iife',minify:true,write:false,metafile:true,target:['es2022'],define:{LAKE:JSON.stringify(art)},legalComments:'inline'});
const js=result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
const html=shell.replaceAll('ICON_DATA',()=>icon).replace('STYLE_DATA',()=>style.replace('FONT_INTER',inter).replace('FONT_LORA',lora)).replace('SCRIPT_DATA',()=>js);
const modules=new Set(Object.keys(result.metafile.inputs).filter(k=>k.startsWith('node_modules/')).map(k=>k.split('/').slice(0,k.startsWith('node_modules/@')?3:2).join('/')));
modules.add('node_modules/@fontsource-variable/inter');modules.add('node_modules/@fontsource-variable/lora');
const licenses=[];
for(const dir of [...modules].sort()){
 const f=(await readdir(dir)).find(s=>/^licen[cs]e(\.md|\.txt)?$/i.test(s));
 if(f)licenses.push(dir.slice(13)+'\n\n'+(await load(dir+'/'+f)).trim());
 else console.log('Check license for',dir);
}
await writeFile('index.html',html.replace('</body>',()=>'<template id="attributions">'+licenses.join('\n\n').replaceAll('&','&amp;').replaceAll('<','&lt;')+'</template></body>'));
console.log('Packaged standalone editor',html.length,'characters');
