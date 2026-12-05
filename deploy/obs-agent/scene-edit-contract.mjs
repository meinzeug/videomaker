export const studioCollections=['Videomaker Studio · Hochformat','Videomaker Studio · Querformat'];
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const obsUuid=value=>typeof value==='string'&&uuid.test(value);
export const sceneTitle=value=>typeof value==='string'&&/^[\p{L}\p{N}][\p{L}\p{N} ._()-]{0,47}$/u.test(value)&&value.trim()===value;
export const overlayTitle=value=>sceneTitle(value)&&Array.from(value).length<=32;
const validText=value=>typeof value==='string'&&value.trim()===value&&Array.from(value).length>0&&Array.from(value).length<=96&&!/\p{C}/u.test(value);
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const only=(value,keys)=>Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
/**
 * @typedef {{
 * type:'sceneEdit', action:'createScene', collection:string, name:string
 * } | {
 * type:'sceneEdit', action:'setText', collection:string, sceneId:string, name:string, text:string
 * }} SceneEdit
 */
/** @returns {SceneEdit|null} */
export function parseSceneEdit(value){
 if(!record(value)||value.type!=='sceneEdit'||!studioCollections.includes(value.collection))return null;
 const {collection,name}=value;
 if(value.action==='createScene'&&sceneTitle(name)&&only(value,['type','action','collection','name']))
  return {type:'sceneEdit',action:'createScene',collection,name};
 if(value.action==='setText'&&obsUuid(value.sceneId)&&overlayTitle(name)&&validText(value.text)&&only(value,['type','action','collection','sceneId','name','text']))
  return {type:'sceneEdit',action:'setText',collection,sceneId:value.sceneId,name,text:value.text};
 return null;
}
/** @typedef {{collection:string, scenes:{id:string,name:string,overlays:string[]}[]}} SceneEditorState */
/** @returns {SceneEditorState|null} */
export function parseSceneEditorState(value){
 if(!record(value)||!studioCollections.includes(value.collection)||!Array.isArray(value.scenes)||value.scenes.length>24)return null;
 const ids=new Set();
 const titles=new Set();
 const scenes=[];
 for(const scene of value.scenes){
  if(!record(scene)||!obsUuid(scene.id)||ids.has(scene.id)||!sceneTitle(scene.name)||titles.has(scene.name)||!Array.isArray(scene.overlays)||scene.overlays.length>12||!scene.overlays.every(overlayTitle)||new Set(scene.overlays).size!==scene.overlays.length)return null;
  ids.add(scene.id);titles.add(scene.name);scenes.push({id:scene.id,name:scene.name,overlays:scene.overlays});
 }
 return {collection:value.collection,scenes};
}
