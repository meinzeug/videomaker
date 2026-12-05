import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parse,control} from '../deploy/obs-agent/desktop/bridge.mjs';

function mock({streaming=false,recording=false,scene='Intro',ignore=false}={}){
 const calls=[];
 const scenes=['Intro','Moderation'];
 return {calls,obs:{
  async snapshot(){return {connected:true,scene,scenes,recording,streaming};},
  async request(type,data){
   calls.push([type,data]);
   if(type==='GetSceneList')return {currentProgramSceneName:scene,scenes:scenes.map(sceneName=>({sceneName}))};
   if(type==='GetStreamStatus')return {outputActive:streaming};
   if(type==='SetCurrentProgramScene'&&!ignore)scene=data.sceneName;
   if(type==='GetRecordStatus')return {outputActive:recording};
   if(type==='StartRecord'&&!ignore)recording=true;
   if(type==='StopRecord'&&!ignore)recording=false;
   return {};
  }
 }};
}
test('desktop accepts only status, named scene switching, and local recording',()=>{
 assert.deepEqual(parse(['status']),{type:'status'});
 assert.deepEqual(parse(['scene','--name','Moderation']),{type:'scene',name:'Moderation',liveConfirmed:false});
 assert.deepEqual(parse(['scene','--name','Moderation','--live-confirmed']),{type:'scene',name:'Moderation',liveConfirmed:true});
 assert.deepEqual(parse(['record','stop']),{type:'record',active:false});
 for(const command of [[],['StartStream'],['stream','start'],['record','toggle'],['record','start','again'],
  ['scene','--name','A\nB'],['scene','--name',''],['scene','--name','x'.repeat(257)],['status','extra']])
  assert.equal(parse(command),null);
});
test('scene existence and on-air confirmation checked before mutations',async()=>{
 const {obs,calls}=mock({streaming:true});
 await assert.rejects(control(obs,parse(['scene','--name','Other'])),/nicht mehr verfügbar/);
 await assert.rejects(control(obs,parse(['scene','--name','Moderation'])),/erneut bestätigen/);
 assert.equal(calls.some(([type])=>type==='SetCurrentProgramScene'),false);
 const after=await control(obs,parse(['scene','--name','Moderation','--live-confirmed']));
 assert.equal(after.scene,'Moderation');
 assert.equal(calls.filter(([type])=>type==='SetCurrentProgramScene').length,1);
});
test('record controls are explicit and repeat never toggles a different state',async()=>{
 const {obs,calls}=mock();
 assert.equal((await control(obs,parse(['record','start']))).recording,true);
 assert.equal((await control(obs,parse(['record','start']))).recording,true);
 assert.equal((await control(obs,parse(['record','stop']))).recording,false);
 assert.equal((await control(obs,parse(['record','stop']))).recording,false);
 assert.deepEqual(calls.map(x=>x[0]),['GetRecordStatus','StartRecord','GetRecordStatus','GetRecordStatus','StopRecord','GetRecordStatus']);
});
test('a command without confirmed resulting state is not retried',async()=>{
 const {obs,calls}=mock({ignore:true});
 await assert.rejects(control(obs,parse(['record','start'])),/nicht bestätigt/);
 await assert.rejects(control(obs,parse(['scene','--name','Moderation'])),/nicht bestätigt/);
 assert.equal(calls.filter(([type])=>type==='StartRecord').length,1);
 assert.equal(calls.filter(([type])=>type==='SetCurrentProgramScene').length,1);
});
