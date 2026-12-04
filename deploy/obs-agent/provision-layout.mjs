import {setTimeout as wait} from 'node:timers/promises';
import {createLayout,layoutFormats,nativeInputKind} from './layout.mjs';

const roles=['moderation','intro','outro'];
const polling=async(request,type,field,want)=>{
 for(let attempt=0;attempt<14;attempt++){
  try{const state=await request(type);if(state[field]===want)return;}catch{}
  await wait(140);
 }
 throw Error('OBS hat die Umschaltung nicht bestätigt: '+type);
};
/** Layout API strictly limits changes to a dedicated pair of previously marked or new profile/collection names. */
export async function provisionLayout(request,{format,brand,title,byline,loadOwnership,storeOwnership,activate=false}){
 if(!Object.hasOwn(layoutFormats,format))throw Error('Unbekanntes Videomaker-Format.');
 const plans=roles.map(role=>createLayout({format,brand,title,byline,role}));
 const first=plans[0],name=first.collection;
 const [r,t,profiles,collections,original,kinds,videoNow]=await Promise.all([
  request('GetRecordStatus'),request('GetStreamStatus'),request('GetProfileList'),request('GetSceneCollectionList'),
  request('GetCurrentProgramScene'),request('GetInputKindList'),request('GetVirtualCamStatus')
 ]);
 if(r.outputActive!==false||t.outputActive!==false||videoNow.outputActive!==false)throw Error('Während Aufnahme, Stream oder virtueller Kamera werden keine Layouts geändert.');
 const native={color:nativeInputKind('color',kinds.inputKinds),text:nativeInputKind('text',kinds.inputKinds)};
 const owned=await loadOwnership();
 if((profiles.profiles.includes(name)||collections.sceneCollections.includes(name))&&!owned.includes(name))
  throw Error('Es gibt bereits ein gleichnamiges für Videomaker nicht registriertes Layout. Es wurde nicht geändert.');
 if(!owned.includes(name))await storeOwnership([...owned,name]);
 let changed=false,complete=false;
 try{
  changed=true;
  if(!profiles.profiles.includes(name))await request('CreateProfile',{profileName:name});
  else if(profiles.currentProfileName!==name)await request('SetCurrentProfile',{profileName:name});
  await polling(request,'GetProfileList','currentProfileName',name);
  if(!collections.sceneCollections.includes(name))await request('CreateSceneCollection',{sceneCollectionName:name});
  else if(collections.currentSceneCollectionName!==name)await request('SetCurrentSceneCollection',{sceneCollectionName:name});
  await polling(request,'GetSceneCollectionList','currentSceneCollectionName',name);
  await polling(request,'GetProfileList','currentProfileName',name);
  await request('SetVideoSettings',first.video);
  const dimensions=await request('GetVideoSettings');
  if(['baseWidth','baseHeight','outputWidth','outputHeight'].some(k=>dimensions[k]!==first.video[k]))throw Error('OBS hat das gewünschte Bildformat nicht übernommen.');
  let {scenes}=await request('GetSceneList');
  for(const plan of plans){
   if(!scenes.some(s=>s.sceneName===plan.sceneName)){
    await request('CreateScene',{sceneName:plan.sceneName});
    ({scenes}=await request('GetSceneList'));
   }
   const {sceneItems}=await request('GetSceneItemList',{sceneName:plan.sceneName});
   const known=new Map(sceneItems.map(x=>[x.sourceName,x]));
   for(const [index,layer] of plan.stack.entries()){
    const existing=known.get(layer.name);let sceneItemId;
    if(existing){
     const settings=await request('GetInputSettings',{inputName:layer.name});
     if(settings.inputKind!==native[layer.source])throw Error('Kollision mit einer nicht passenden OBS-Quelle.');
     await request('SetInputSettings',{inputName:layer.name,inputSettings:layer.settings,overlay:true});
     sceneItemId=existing.sceneItemId;
    }else{
     ({sceneItemId}=await request('CreateInput',{sceneName:plan.sceneName,inputName:layer.name,inputKind:native[layer.source],inputSettings:layer.settings,sceneItemEnabled:true}));
    }
    const sceneItemTransform={positionX:layer.x,positionY:layer.y,alignment:5};
    if(layer.source==='text')Object.assign(sceneItemTransform,{boundsType:'OBS_BOUNDS_MAX_ONLY',boundsAlignment:5,boundsWidth:layer.width,boundsHeight:layer.height});
    await request('SetSceneItemTransform',{sceneName:plan.sceneName,sceneItemId,sceneItemTransform});
    await request('SetSceneItemIndex',{sceneName:plan.sceneName,sceneItemId,sceneItemIndex:index});
   }
   const updated=await request('GetSceneItemList',{sceneName:plan.sceneName});
   if(!plan.stack.every(layer=>updated.sceneItems.some(entry=>entry.sourceName===layer.name)))throw Error('Eine OBS-Quelle fehlt nach dem Einrichten.');
  }
  if(activate){
   await request('SetCurrentProgramScene',{sceneName:first.sceneName});
   await polling(request,'GetCurrentProgramScene','currentProgramSceneName',first.sceneName);
  }
  complete=true;
  return {profile:name,collection:name,scenes:plans.map(x=>x.sceneName),width:first.video.baseWidth,height:first.video.baseHeight,active:activate,source:'neutral'};
 }finally{
  if(changed&&(!activate||!complete)){
   const current=await request('GetSceneCollectionList');
   if(current.currentSceneCollectionName!==collections.currentSceneCollectionName){
    await request('SetCurrentSceneCollection',{sceneCollectionName:collections.currentSceneCollectionName});
    await polling(request,'GetSceneCollectionList','currentSceneCollectionName',collections.currentSceneCollectionName);
   }
   const activeProfile=await request('GetProfileList');
   if(activeProfile.currentProfileName!==profiles.currentProfileName){
    await request('SetCurrentProfile',{profileName:profiles.currentProfileName});
    await polling(request,'GetProfileList','currentProfileName',profiles.currentProfileName);
   }
   const activeScene=await request('GetCurrentProgramScene');
   if(activeScene.currentProgramSceneName!==original.currentProgramSceneName){
    await request('SetCurrentProgramScene',{sceneName:original.currentProgramSceneName});
    await polling(request,'GetCurrentProgramScene','currentProgramSceneName',original.currentProgramSceneName);
   }
  }
 }
}
