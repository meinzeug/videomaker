import {cp,mkdir,readFile,readdir,rename,rm,writeFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import postcss from 'postcss';

const [, , source, target, version]=process.argv;
if(!source||!target||!/^[a-f0-9]{40}$/.test(version||''))throw new Error('FreeCut build parameters invalid');
const html=await readFile(join(source,'studio-editor.html'),'utf8');
const entry=html.match(/<script type="module" crossorigin src="\/editor-assets\/(assets\/[a-zA-Z0-9._-]+\.js)"/)?.[1];
const styles=[...html.matchAll(/<link rel="stylesheet" crossorigin href="\/editor-assets\/(assets\/[a-zA-Z0-9._-]+\.css)"/g)].map(match=>match[1]);
if(!entry||!styles.length)throw new Error('Editor script or stylesheet missing');
async function scopeStyles(dir){
 for(const child of await readdir(dir,{withFileTypes:true})){
  const file=join(dir,child.name);
  if(child.isDirectory()){await scopeStyles(file);continue;}
  if(!child.name.endsWith('.css'))continue;
  const css=postcss.parse(await readFile(file,'utf8'));
  css.walkRules(rule=>{
   for(let p=rule.parent;p;p=p.parent)if(p.type==='atrule'&&/keyframes$/.test(p.name))return;
   rule.selector=rule.selector.replace(/(?:^|(?<=,))\s*(?::root|:host|html|body)(?![\w:(-])/g,':scope');
   const scope=postcss.atRule({name:'scope',params:'(.vm-freecut-scope, .vm-freecut-portals)'});
   rule.before(scope);scope.append(rule);
  });
  await writeFile(file,css.toString());
 }
}
const incoming=target+'.incoming-'+process.pid;
await mkdir(dirname(target),{recursive:true});
await mkdir(incoming);
try{
 for(const name of await readdir(source)){
  if(['sw.js','manifest.webmanifest','studio-editor.html','.vite','.gitkeep'].includes(name))continue;
  await cp(join(source,name),join(incoming,name),{recursive:true,filter:path=>!path.endsWith('.map')});
 }
 await scopeStyles(incoming);
 for(const path of [entry,...styles])await readFile(join(incoming,path));
 await writeFile(join(incoming,'studio.json'),JSON.stringify({entry,styles,version})+'\n');
 // The editor package is built in a separate release checkout, never over a running server.
 try{await rename(target,target+'.previous-'+process.pid);}catch(err){if(err.code!=='ENOENT')throw err;}
 try{await rename(incoming,target);}catch(err){await rename(target+'.previous-'+process.pid,target).catch(()=>{});throw err;}
 await rm(target+'.previous-'+process.pid,{recursive:true,force:true});
}finally{await rm(incoming,{recursive:true,force:true});}
