import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import Database from 'better-sqlite3';
import {ensureObsSchema,obsBeat,obsEnqueue,parseObsBeat,parseObsCommand} from '../lib/obs-control.ts';
import {parseSceneEdit,parseSceneEditorState} from '../deploy/obs-agent/scene-edit-contract.mjs';
import {execute} from '../deploy/obs-agent/agent.mjs';
import {runSceneEdit,sceneEditorState,SceneEditRejected} from '../deploy/obs-agent/scene-editor.mjs';

const collection='Videomaker Studio · Hochformat';
const other='Videomaker Studio · Querformat';
const sceneLabel='Interview';
const scenePath=collection+' · Eigene Szene · '+sceneLabel;
const textLabel='Bauchbinde';
const textPath=scenePath+' / Text · '+textLabel;
const make={type:'sceneEdit',action:'createScene',collection,name:sceneLabel};
const setText=sceneId=>({type:'sceneEdit',action:'setText',collection,sceneId,name:textLabel,text:'Videomaker · Live im Studio'});
const kind='text_ft2_source_v2';

function fakeObs(){
 const calls=[], scenes=[], inputs=[], groups=[], items=new Map();
 let active=collection,record=false,stream=false,virtual=false,program='Eigene vorhandene Szene', transformFails=false;
 function addScene(sceneName){const scene={sceneName,sceneUuid:randomUUID()};scenes.push(scene);items.set(scene.sceneUuid,[]);return scene;}
 const original=addScene(program);
 return {
  original,scenes,inputs,items,calls,groups,
  activate(name){active=name;},
  busy(mode){record=mode==='record';stream=mode==='stream';virtual=mode==='virtual';},
  breakTransform(){transformFails=true;},
  addScene,
  async request(type,data){
   calls.push({type,data});
   switch(type){
    case 'GetSceneCollectionList':return {currentSceneCollectionName:active};
    case 'GetRecordStatus':return {outputActive:record};
    case 'GetStreamStatus':return {outputActive:stream};
    case 'GetVirtualCamStatus':return {outputActive:virtual};
    case 'GetSceneList':return {scenes:[...scenes],currentProgramSceneName:program};
    case 'CreateScene':return addScene(data.sceneName);
    case 'GetInputList':return {inputs:[...inputs]};
    case 'GetInputKindList':return {inputKinds:[kind]};
    case 'GetGroupList':return {groups};
    case 'GetSceneItemList':return {sceneItems:items.get(data.sceneUuid)};
    case 'GetGroupSceneItemList':return {sceneItems:items.get(data.sceneName)};
    case 'GetVideoSettings':return {baseWidth:1080,baseHeight:1920};
    case 'GetInputSettings':return inputs.find(x=>x.inputUuid===data.inputUuid);
    case 'SetInputSettings':Object.assign(inputs.find(x=>x.inputUuid===data.inputUuid).inputSettings,data.inputSettings);return {};
    case 'CreateInput':{
     const inputUuid=randomUUID(),sceneItemId=items.get(data.sceneUuid).length+1;
     inputs.push({inputName:data.inputName,inputKind:data.inputKind,inputUuid,inputSettings:data.inputSettings});
     items.get(data.sceneUuid).push({sourceName:data.inputName,sourceUuid:inputUuid,sceneItemId});
     return {inputUuid,sceneItemId};
    }
    case 'SetSceneItemTransform':
     if(transformFails)throw Error('fake transport lost');
     return {};
    default:throw Error('Unexpected request: '+type);
   }
  },
 };
}
async function fixture(t,owned=[collection]){
 const dir=await mkdtemp(join(tmpdir(),'vm-scene-test-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 await writeFile(join(dir,'layout-ownership.json'),JSON.stringify(owned));
 return {dir,obs:fakeObs()};
}

test('scene editor contracts reject asset injection, malformed state, and unknown collection',()=>{
 assert.deepEqual(parseSceneEdit(make),make);
 for(const command of [{...make,collection:'Eigene Sammlung'},{...make,name:'/tmp/path'},{...make,name:'Titel\nZeile'},{...make,inputKind:'browser_source'},{...setText('whatever')},{...setText(randomUUID()),text:'foo\u202Ebar'}])assert.equal(parseSceneEdit(command),null);
 assert.deepEqual(parseSceneEditorState({collection,scenes:[]}),{collection,scenes:[]});
 assert.equal(parseSceneEditorState({collection,scenes:[{id:'forged',name:sceneLabel,overlays:[textLabel]}]}),null);
});

test('creates a registered scene without switching, then creates and edits one scoped text input',async t=>{
 const {dir,obs}=await fixture(t);
 await runSceneEdit(obs,make,dir);
 const created=obs.scenes.find(s=>s.sceneName===scenePath);
 assert.ok(created);
 assert.equal((await obs.request('GetSceneList')).currentProgramSceneName,obs.original.sceneName);
 assert.deepEqual(await sceneEditorState(obs,obs.scenes,dir),{collection,scenes:[{id:created.sceneUuid,name:sceneLabel,overlays:[]}]});
 const command=setText(created.sceneUuid);
 await runSceneEdit(obs,command,dir);
 const [input]=obs.inputs;
 assert.equal(input.inputName,textPath);
 assert.equal(input.inputSettings.text,command.text);
 assert.equal(input.inputSettings.from_file,false);
 assert.equal(obs.items.get(created.sceneUuid).length,1);
 assert.equal(obs.items.get(obs.original.sceneUuid).length,0);
 assert.deepEqual((await sceneEditorState(obs,obs.scenes,dir)).scenes[0].overlays,[textLabel]);
 await runSceneEdit(obs,{...command,text:'Neuer Text'},dir);
 assert.equal(input.inputSettings.text,'Neuer Text');
 assert.equal(obs.calls.filter(x=>x.type==='CreateInput').length,1);
 assert.equal(obs.calls.filter(x=>x.type==='SetSceneItemTransform').length,1);
 assert.equal(obs.calls.filter(x=>x.type==='SetInputSettings').length,1);
 const manifest=JSON.parse(await readFile(join(dir,'scene-editor-ownership.json'),'utf8'));
 assert.equal(manifest[collection][0].overlays[0].id,input.inputUuid);
});

test('rejects unregistered layout, stale collection, active outputs, duplicate names and arbitrary scenes',async t=>{
 const {dir,obs}=await fixture(t,[]);
 await assert.rejects(runSceneEdit(obs,make,dir),SceneEditRejected);
 await writeFile(join(dir,'layout-ownership.json'),JSON.stringify([collection,other]));
 obs.activate(other);await assert.rejects(runSceneEdit(obs,make,dir),SceneEditRejected);
 obs.activate(collection);
 for(const mode of ['record','stream','virtual']){
  obs.busy(mode);await assert.rejects(runSceneEdit(obs,make,dir),SceneEditRejected);
 }
 obs.busy('');
 obs.addScene(scenePath);
 assert.deepEqual((await sceneEditorState(obs,obs.scenes,dir)).scenes,[]);
 await assert.rejects(runSceneEdit(obs,make,dir),SceneEditRejected);
 await assert.rejects(runSceneEdit(obs,setText(obs.original.sceneUuid),dir),SceneEditRejected);
 assert.equal(obs.calls.some(x=>x.type==='CreateInput'||x.type==='CreateScene'),false);
});

test('never edits an input reused by another scene or group, replaced or made file-backed',async t=>{
 const {dir,obs}=await fixture(t);
 await runSceneEdit(obs,make,dir);
 const scene=obs.scenes.find(s=>s.sceneName===scenePath),cmd=setText(scene.sceneUuid);
 await runSceneEdit(obs,cmd,dir);
 const [item]=obs.items.get(scene.sceneUuid),[input]=obs.inputs;
 obs.items.get(obs.original.sceneUuid).push(item);
 await assert.rejects(runSceneEdit(obs,cmd,dir),SceneEditRejected);
 obs.items.get(obs.original.sceneUuid).pop();
 obs.groups.push('Local group');obs.items.set('Local group',[item]);
 await assert.rejects(runSceneEdit(obs,cmd,dir),SceneEditRejected);
 obs.groups.pop();
 input.inputSettings.from_file=true;
 await assert.rejects(runSceneEdit(obs,cmd,dir),SceneEditRejected);
 input.inputSettings.from_file=false; input.inputUuid=randomUUID();
 await assert.rejects(runSceneEdit(obs,cmd,dir),SceneEditRejected);
 assert.equal(obs.calls.some(x=>x.type==='SetInputSettings'),false);
});

test('leaves managed scenes used as nested sources alone',async t=>{
 const {dir,obs}=await fixture(t);
 await runSceneEdit(obs,make,dir);
 const scene=obs.scenes.find(s=>s.sceneName===scenePath),cmd=setText(scene.sceneUuid);
 const foreignItems=obs.items.get(obs.original.sceneUuid);
 const nested={sourceUuid:scene.sceneUuid,sourceName:scene.sceneName,sceneItemId:1};
 foreignItems.push(nested);
 await assert.rejects(runSceneEdit(obs,cmd,dir),SceneEditRejected);
 assert.equal(obs.inputs.length,0);
 foreignItems.pop();
 await runSceneEdit(obs,cmd,dir);
 foreignItems.push(nested);
 await assert.rejects(runSceneEdit(obs,{...cmd,text:'Nicht überschreiben'},dir),SceneEditRejected);
 assert.equal(obs.inputs[0].inputSettings.text,cmd.text);
});

test('does not claim registration or adopt the source after a partial create',async t=>{
 const {dir,obs}=await fixture(t);
 await runSceneEdit(obs,make,dir);
 const scene=obs.scenes.find(s=>s.sceneName===scenePath),cmd=setText(scene.sceneUuid);
 obs.breakTransform();
 await assert.rejects(runSceneEdit(obs,cmd,dir),error=>error.message==='OBS-Änderung nicht vollständig bestätigt.'&&error.cause?.message==='fake transport lost');
 assert.deepEqual((await sceneEditorState(obs,obs.scenes,dir)).scenes[0].overlays,[]);
 await assert.rejects(runSceneEdit(obs,cmd,dir),SceneEditRejected);
 assert.equal(obs.calls.filter(x=>x.type==='CreateInput').length,1);
 await assert.rejects(readFile(join(dir,'layout-provision.lock')), {code:'ENOENT'});
});

test('the real command queue rechecks capability and scope before dispatch; agent opt-in is required',async()=>{
 const db=new Database(':memory:');
 try{
  ensureObsSchema(db);
  const sceneId=randomUUID(), state={connected:true,scene:'Intro',scenes:['Intro'],recording:false,streaming:false};
  const command=parseObsCommand(make,false);
  const eligible={...state,sceneEditor:{collection,scenes:[{id:sceneId,name:sceneLabel,overlays:[]}]}};
  obsBeat(db,parseObsBeat({state}),false);
  assert.equal(obsEnqueue(db,command,()=>true).status,409);
  obsBeat(db,parseObsBeat({state:eligible}),false);
  assert.equal(obsEnqueue(db,parseObsCommand(setText(randomUUID()),false),()=>true).status,409);
  assert.equal(obsEnqueue(db,command,()=>false).status,403);
  const queued=obsEnqueue(db,command,()=>true);
  assert.equal(queued.status,202);
  assert.equal(obsBeat(db,parseObsBeat({state:{...eligible,streaming:true}}),false),null);
  obsBeat(db,parseObsBeat({state:eligible}),false);
  const edit=parseObsCommand(setText(sceneId),false);
  const reopened=obsEnqueue(db,edit,()=>true);
  assert.equal(reopened.status,202);
  assert.deepEqual(obsBeat(db,parseObsBeat({state:eligible}),false),{id:reopened.id,command:edit});
  assert.equal(await execute(fakeObs(),command,false,false),'rejected');
 }finally{db.close();}
});
