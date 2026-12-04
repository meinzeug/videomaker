import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createLayout,layoutFormats,nativeInputKind,obsColor} from '../deploy/obs-agent/layout.mjs';
test('each OBS format has its own canvas, profile and three titled scenes',()=>{
 for(const [format,f] of Object.entries(layoutFormats)){
  const layouts=['moderation','intro','outro'].map(role=>createLayout({format,role}));
  assert.equal(new Set(layouts.map(x=>x.sceneName)).size,3);
  assert.equal(new Set(layouts.map(x=>x.collection)).size,1);
  for(const plan of layouts){
   assert.equal(plan.video.baseWidth,f.width);assert.equal(plan.video.baseHeight,f.height);
   const names=plan.stack.map(x=>x.name);
   assert.equal(new Set(names).size,names.length);
   for(const layer of plan.stack){
    assert.ok(layer.x>=0&&layer.y>=0);
    assert.ok(layer.x+(layer.width||layer.settings.width)<=f.width);
    assert.ok(layer.y+(layer.height||layer.settings.height)<=f.height);
   }
  }
 }
 assert.notEqual(createLayout({format:'vertical'}).profile,createLayout({format:'landscape'}).profile);
});
test('native input kinds are allowlisted and text is bounded plain Unicode',()=>{
 assert.equal(nativeInputKind('text',['text_gdiplus','text_ft2_source_v2']),'text_ft2_source_v2');
 assert.throws(()=>nativeInputKind('color',['browser_source']),/nicht verfügbar/);
 assert.equal(obsColor(0,0,0),0xff000000);
 const plan=createLayout({format:'vertical',title:'\n\u202e'+('🙂'.repeat(90)),brand:'\t'});
 const title=plan.stack.find(x=>x.name.endsWith(' / Titel')).settings.text;
 assert.equal(Array.from(title).length,55);assert.ok(!title.includes('\u202e'));
 assert.throws(()=>createLayout({format:'unknown'}),/Format/);
});
import {provisionLayout} from '../deploy/obs-agent/provision-layout.mjs';

function testObs({occupied=false,streaming=false}={}){
 let profile='Dennis',collection='Privat',scene='Privatszene',video={baseWidth:1};
 const profiles=new Set([profile]),collections=new Map([[collection,new Map([[scene,[]]])]]),calls=[];
 if(occupied)profiles.add('Videomaker Studio · Hochformat');
 let ownership=[];
 const options={format:'vertical',loadOwnership:()=>ownership,storeOwnership:(record)=>{ownership=record;}};
 function current(){return collections.get(collection);}
 const request=async(type,data={})=>{
  calls.push([type,data]);
  switch(type){
   case 'GetRecordStatus': case 'GetVirtualCamStatus':return {outputActive:false};
   case 'GetStreamStatus':return {outputActive:streaming};
   case 'GetProfileList':return {currentProfileName:profile,profiles:[...profiles]};
   case 'GetSceneCollectionList':return {currentSceneCollectionName:collection,sceneCollections:[...collections.keys()]};
   case 'GetCurrentProgramScene':return {currentProgramSceneName:scene};
   case 'GetInputKindList':return {inputKinds:['color_source_v3','text_ft2_source_v2']};
   case 'CreateProfile':profiles.add(data.profileName);profile=data.profileName;return {};
   case 'SetCurrentProfile':profile=data.profileName;return {};
   case 'CreateSceneCollection':collection=data.sceneCollectionName;collections.set(collection,new Map([['Standard',[]]]));scene='Standard';return {};
   case 'SetCurrentSceneCollection':collection=data.sceneCollectionName;scene=[...current().keys()][0];return {};
   case 'SetVideoSettings':video=data;return {};
   case 'GetVideoSettings':return video;
   case 'GetSceneList':return {scenes:[...current().keys()].map(sceneName=>({sceneName}))};
   case 'CreateScene':current().set(data.sceneName,[]);return {};
   case 'GetSceneItemList':return {sceneItems:current().get(data.sceneName)};
   case 'CreateInput':{
    const list=current().get(data.sceneName),sceneItemId=list.length+1;
    list.push({sceneItemId,sourceName:data.inputName,inputKind:data.inputKind});
    return {sceneItemId};
   }
   case 'SetSceneItemTransform':case 'SetSceneItemIndex':case 'SetInputSettings':return {};
   case 'GetInputSettings':return [...current().values()].flat().find(x=>x.sourceName===data.inputName);
   case 'SetCurrentProgramScene':scene=data.sceneName;return {};
   default:throw Error(type);
  }
 };
 return {options,request,calls};
}
test('prepares six layout paths in distinct sessions, updates owned assets and restores the original selection',async()=>{
 const x=testObs();
 const prepared=await provisionLayout(x.request,x.options);
 assert.equal(prepared.active,false);
 assert.equal(prepared.scenes.length,3);
 assert.equal((await x.request('GetProfileList')).currentProfileName,'Dennis');
 assert.equal((await x.request('GetCurrentProgramScene')).currentProgramSceneName,'Privatszene');
 await provisionLayout(x.request,{...x.options,title:'Neue Titelzeile',activate:true});
 assert.equal((await x.request('GetCurrentProgramScene')).currentProgramSceneName,prepared.scenes[0]);
 assert.equal(x.calls.filter(([name])=>name==='CreateProfile').length,1);
 assert.ok(x.calls.some(([name])=>name==='SetInputSettings'));
 const landscape=await provisionLayout(x.request,{...x.options,format:'landscape'});
 assert.equal(landscape.scenes.length,3); assert.equal(landscape.width,1920);
 assert.equal((await x.request('GetProfileList')).currentProfileName,prepared.profile);
});
test('refuses existing unmanaged profiles or changes during streams',async()=>{
 for(const guards of [{occupied:true},{streaming:true}]){
  const x=testObs(guards);
  await assert.rejects(provisionLayout(x.request,x.options),/registriertes Layout|Aufnahme, Stream/);
  assert.ok(!x.calls.some(([name])=>/^Set|^Create/.test(name)));
 }
});
