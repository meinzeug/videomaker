import {randomUUID} from 'node:crypto';
import {open,mkdir,readFile,rename,unlink,writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {nativeInputKind,obsColor} from './layout.mjs';
import {obsUuid,overlayTitle,parseSceneEdit,sceneTitle,studioCollections} from './scene-edit-contract.mjs';

export class SceneEditRejected extends Error {}
const rejected=()=>new SceneEditRejected('Die Szene oder Quelle ist nicht eindeutig für Videomaker freigegeben.');
const activeCollection=async obs=>(await obs.request('GetSceneCollectionList')).currentSceneCollectionName;
const studioDir=()=>join(homedir(),'.config','videomaker-obs');
const customSceneName=(collection,name)=>collection+' · Eigene Szene · '+name;
const customInputName=(scene,name)=>scene+' / Text · '+name;
async function readJson(path, fallback){
 try{return JSON.parse(await readFile(path,'utf8'));}catch(e){if(e.code==='ENOENT')return fallback;throw e;}
}
async function load(dir,collection){
 const owned=await readJson(join(dir,'layout-ownership.json'),[]);
 if(!Array.isArray(owned)||!owned.includes(collection))throw rejected();
 // Each entry records UUIDs acknowledged by OBS after this editor created them.
 const manifest=await readJson(join(dir,'scene-editor-ownership.json'),{});
 if(!manifest||typeof manifest!=='object'||Array.isArray(manifest))throw rejected();
 const entries=manifest[collection]??[];
 if(!Array.isArray(entries)||entries.length>24)throw rejected();
 const ids=new Set(),names=new Set(),inputIds=new Set();
 for(const entry of entries){
  if(!entry||!obsUuid(entry.id)||ids.has(entry.id)||!sceneTitle(entry.name)||names.has(entry.name)||!Array.isArray(entry.overlays)||entry.overlays.length>12)throw rejected();
  ids.add(entry.id);names.add(entry.name);
  const overlayNames=new Set();
  for(const item of entry.overlays){
   if(!item||!obsUuid(item.id)||inputIds.has(item.id)||!overlayTitle(item.name)||overlayNames.has(item.name))throw rejected();
   inputIds.add(item.id);overlayNames.add(item.name);
  }
 }
 return {manifest,entries};
}
async function save(dir,manifest){
 const temp=join(dir,'.scene-editor-'+randomUUID());
 try{
  await writeFile(temp,JSON.stringify(manifest)+'\n',{mode:0o600,flag:'wx'});
  await rename(temp,join(dir,'scene-editor-ownership.json'));
 }finally{await unlink(temp).catch(()=>{});}
}
async function requireIdle(obs,collection){
 const [active,record,stream,virtual]=await Promise.all([
  activeCollection(obs),obs.request('GetRecordStatus'),obs.request('GetStreamStatus'),obs.request('GetVirtualCamStatus')
 ]);
 if(active!==collection||record.outputActive!==false||stream.outputActive!==false||virtual.outputActive!==false)throw rejected();
}
function findScene(scenes,collection,entry){
 return scenes.find(scene=>scene.sceneUuid===entry.id&&scene.sceneName===customSceneName(collection,entry.name));
}
export async function sceneEditorState(obs,scenes,dir=studioDir()){
 try{
  const collection=await activeCollection(obs);
  if(!studioCollections.includes(collection))return null;
  const {entries}=await load(dir,collection);
  return {collection,scenes:entries.filter(entry=>findScene(scenes,collection,entry)).map(entry=>({
   id:entry.id,name:entry.name,overlays:entry.overlays.map(x=>x.name)
  }))};
 }catch{return null;}
}
async function checkIsolation(obs,scenes,sceneUuid,inputUuid){
 const {groups}=await obs.request('GetGroupList');
 if(!Array.isArray(groups)||!groups.every(name=>typeof name==='string')||groups.length+scenes.length>100)throw rejected();
 const refs=[];
 const targets=[...scenes.map(scene=>({kind:'GetSceneItemList',id:scene.sceneUuid,param:{sceneUuid:scene.sceneUuid}})),
  ...groups.map(sceneName=>({kind:'GetGroupSceneItemList',id:null,param:{sceneName}}))];
 if(scenes.some(scene=>!obsUuid(scene.sceneUuid)))throw rejected();
 // Check grouped as well as direct use. A global OBS input edit must not change another scene.
 for(let start=0;start<targets.length;start+=10){
  await Promise.all(targets.slice(start,start+10).map(async target=>{
   const {sceneItems}=await obs.request(target.kind,target.param);
   if(!Array.isArray(sceneItems)||sceneItems.some(item=>!obsUuid(item.sourceUuid)))throw rejected();
   for(const item of sceneItems){
    if(item.sourceUuid===sceneUuid)throw rejected(); // A nested scene would change its parent too.
    if(inputUuid&&item.sourceUuid===inputUuid)refs.push(target.id);
   }
  }));
 }
 if(inputUuid&&(refs.length!==1||refs[0]!==sceneUuid))throw rejected();
}
export async function runSceneEdit(obs,value,dir=studioDir()){
 const command=parseSceneEdit(value);
 if(!command)throw rejected();
 const {collection}=command;
 await mkdir(dir,{recursive:true,mode:0o700});
 // Serialize with built-in layout provisioning (including the separate local layout CLI).
 const lock=join(dir,'layout-provision.lock');
 let fd;
 try{fd=await open(lock,'wx',0o600);}catch(e){if(e.code==='EEXIST')throw rejected();throw e;}
 let attemptedMutation=false;
 try{
  await requireIdle(obs,collection);
  const {manifest,entries}=await load(dir,collection);
  const {scenes}=await obs.request('GetSceneList');
  if(!Array.isArray(scenes))throw rejected();
  if(command.action==='createScene'){
   const sceneName=customSceneName(collection,command.name);
   if(entries.length>=24||entries.some(x=>x.name===command.name)||scenes.some(x=>x.sceneName===sceneName))throw rejected();
   await requireIdle(obs,collection);
   attemptedMutation=true;
   const {sceneUuid}=await obs.request('CreateScene',{sceneName});
   if(!obsUuid(sceneUuid))throw Error('OBS hat die Szenen-ID nicht bestätigt.');
   const {scenes:confirmed}=await obs.request('GetSceneList');
   const entry={id:sceneUuid,name:command.name,overlays:[]};
   if((await activeCollection(obs))!==collection||!findScene(confirmed,collection,entry))throw Error('Die neue Szene konnte nicht bestätigt werden.');
   await save(dir,{...manifest,[collection]:[...entries,entry]});
   return;
  }
  const entry=entries.find(x=>x.id===command.sceneId);
  const scene=entry&&findScene(scenes,collection,entry);
  if(!entry||!scene)throw rejected();
  const sceneName=scene.sceneName, inputName=customInputName(sceneName,command.name);
  const overlay=entry.overlays.find(x=>x.name===command.name);
  const [{inputs},{inputKinds}]=await Promise.all([obs.request('GetInputList'),obs.request('GetInputKindList')]);
  const inputKind=nativeInputKind('text',inputKinds);
  if(!Array.isArray(inputs))throw rejected();
  if(overlay){
   const item=inputs.find(x=>x.inputName===inputName&&x.inputUuid===overlay.id&&x.inputKind===inputKind);
   if(!item)throw rejected();
   const settings=await obs.request('GetInputSettings',{inputUuid:overlay.id});
   if(settings.inputKind!==inputKind||settings.inputSettings?.from_file===true)throw rejected();
   await checkIsolation(obs,scenes,entry.id,overlay.id);
   await requireIdle(obs,collection);
   attemptedMutation=true;
   await obs.request('SetInputSettings',{inputUuid:overlay.id,inputSettings:{text:command.text},overlay:true});
   const confirmed=await obs.request('GetInputSettings',{inputUuid:overlay.id});
   if((await activeCollection(obs))!==collection||confirmed.inputSettings?.text!==command.text)throw Error('OBS hat den Text nicht bestätigt.');
   return;
  }
  if(entry.overlays.length>=12||inputs.some(x=>x.inputName===inputName))throw rejected();
  const {baseWidth,baseHeight}=await obs.request('GetVideoSettings');
  if(!Number.isInteger(baseWidth)||baseWidth<320||baseWidth>7680||!Number.isInteger(baseHeight)||baseHeight<320||baseHeight>7680)throw rejected();
  await checkIsolation(obs,scenes,entry.id);
  await requireIdle(obs,collection);
  const width=Math.round(baseWidth*.74),textColor=obsColor(255,255,255);
  attemptedMutation=true;
  const {inputUuid,sceneItemId}=await obs.request('CreateInput',{
   sceneUuid:entry.id,inputName,inputKind,sceneItemEnabled:true,
   inputSettings:{text:command.text,from_file:false,font:{face:'DejaVu Sans',size:44,style:'Bold',flags:0},color1:textColor,color2:textColor,outline:true,word_wrap:true,custom_width:width},
  });
  if(!obsUuid(inputUuid)||!Number.isInteger(sceneItemId))throw Error('OBS hat die Textquelle nicht bestätigt.');
  await requireIdle(obs,collection);
  await obs.request('SetSceneItemTransform',{sceneUuid:entry.id,sceneItemId,sceneItemTransform:{
   positionX:Math.round(baseWidth*.08),positionY:Math.round(baseHeight*Math.min(.78,.12+entry.overlays.length*.06)),alignment:5,
   boundsType:'OBS_BOUNDS_MAX_ONLY',boundsAlignment:5,boundsWidth:width,boundsHeight:Math.round(baseHeight*.18),
  }});
  const [settings,placed]=await Promise.all([obs.request('GetInputSettings',{inputUuid}),obs.request('GetSceneItemList',{sceneUuid:entry.id})]);
  if((await activeCollection(obs))!==collection||settings.inputSettings?.text!==command.text||!placed.sceneItems?.some(x=>x.sceneItemId===sceneItemId&&x.sourceUuid===inputUuid))throw Error('Die neue Textquelle konnte nicht bestätigt werden.');
  entry.overlays.push({name:command.name,id:inputUuid});
  await save(dir,{...manifest,[collection]:entries});
 }catch(error){
  if(attemptedMutation)throw Error('OBS-Änderung nicht vollständig bestätigt.',{cause:error});
  throw error;
 }finally{try{await fd.close();}finally{await unlink(lock);}}
}
