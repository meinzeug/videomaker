import {test} from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import {ensureObsSchema,obsBeat,obsEnqueue,obsView,parseObsBeat,parseObsCommand,readObsJson} from '../lib/obs-control.ts';
import {configuration,execute,obsAuth} from '../deploy/obs-agent/agent.mjs';
const at=50_000;
const ready={connected:true,scene:'Intro',scenes:['Intro','Studio'],recording:false,streaming:false};
const db=()=>{const d=new Database(':memory:');ensureObsSchema(d);return d;};
test('queue is authenticated, limited to available scenes and delivered once',()=>{
 const d=db();
 assert.equal(obsEnqueue(d,{type:'record',active:true},()=>true,at).status,409);
 obsBeat(d,{state:ready,ack:null},false,at);
 assert.equal(obsEnqueue(d,{type:'record',active:true},()=>false,at).status,403);
 assert.equal(obsEnqueue(d,{type:'scene',scene:'Missing'},()=>true,at).status,400);
 const result=obsEnqueue(d,{type:'scene',scene:'Studio'},()=>true,at);
 assert.equal(result.status,202);
 assert.equal(obsEnqueue(d,{type:'record',active:true},()=>true,at).status,409);
 assert.deepEqual(obsBeat(d,{state:ready,ack:null},false,at+1),{id:result.id,command:{type:'scene',scene:'Studio'}});
 assert.equal(obsBeat(d,{state:ready,ack:null},false,at+2),null);
 obsBeat(d,{state:ready,ack:{id:result.id,outcome:'applied'}},false,at+3);
 assert.deepEqual(obsView(d,at+4).command,{id:result.id,phase:'done',outcome:'applied'});
});
test('expired or uncertain commands never redeliver and disconnected agent cannot receive a command',()=>{
 const d=db();obsBeat(d,{state:ready,ack:null},false,at);
 obsEnqueue(d,{type:'record',active:true},()=>true,at);
 assert.equal(obsBeat(d,{state:{connected:false},ack:null},false,at+2),null);
 assert.equal(obsView(d,at+15_001).command.phase,'expired');
 assert.equal(obsBeat(d,{state:ready,ack:null},false,at+16_000),null);
 obsEnqueue(d,{type:'record',active:true},()=>true,at+16_001);
 assert.ok(obsBeat(d,{state:ready,ack:null},false,at+16_002));
 assert.equal(obsView(d,at+46_003).command.phase,'uncertain');
 assert.equal(obsBeat(d,{state:ready,ack:null},false,at+46_004),null);
});
test('strict stream opt-in, validation and body limits',async()=>{
 assert.equal(parseObsCommand({type:'stream',active:true},false),null);
 assert.equal(parseObsCommand({type:'stream',active:true},true),null);
 assert.deepEqual(parseObsCommand(streamStart,true),streamStart);
 assert.equal(parseObsBeat({state:ready,ack:{id:'wrong',outcome:'applied'}}),null);
 assert.equal(await readObsJson(new Request('http://localhost',{method:'POST',headers:{'content-type':'application/json'},body:'{"example":42}'}),5), null);
 assert.throws(()=>configuration({OBS_AGENT_SERVER:'https://example.test',OBS_AGENT_TOKEN:'a'.repeat(43),OBS_AGENT_OBS_URL:'ws://example.test:4455'}),/localhost/);
 assert.equal(configuration({OBS_AGENT_SERVER:'https://example.test',OBS_AGENT_TOKEN:'a'.repeat(43)}).allowStream,false);
 assert.equal(obsAuth('a','b','c').length,44);
});
test('agent uses state-changing requests only when needed',async()=>{
 const calls=[];
 const obs={request:async(type,data)=>{calls.push([type,data]);return type==='GetRecordStatus'?{outputActive:true}:{};}};
 assert.equal(await execute(obs,{type:'record',active:true},false),'applied');
 assert.equal(await execute(obs,{type:'stream',active:true},false),'rejected');
 assert.equal(await execute(obs,{type:'record',active:false},false),'applied');
 assert.deepEqual(calls.map(c=>c[0]),['GetRecordStatus','GetRecordStatus','StopRecord']);
});
test('layout commands are allowlisted and only reach a ready and capable agent',()=>{
 const d=db();
 assert.equal(parseObsCommand({type:'layout',format:'bad'},false),null);
 assert.equal(parseObsCommand({type:'layout',format:'vertical',title:'x'.repeat(79)},false),null);
 const command=parseObsCommand({type:'layout',format:'vertical',title:'Test'},false);
 obsBeat(d,{state:ready,ack:null},false,at);
 assert.equal(obsEnqueue(d,command,()=>true,at).status,409);
 obsBeat(d,{state:{...ready,layoutEnabled:true,recording:true},ack:null},false,at);
 assert.equal(obsEnqueue(d,command,()=>true,at).status,409);
 obsBeat(d,{state:{...ready,layoutEnabled:true},ack:null},false,at);
 const result=obsEnqueue(d,command,()=>true,at);
 assert.equal(result.status,202);
 assert.deepEqual(obsBeat(d,{state:{...ready,layoutEnabled:true},ack:null},false,at+1),{id:result.id,command});
});

const streamStart={type:'stream',active:true,confirmLive:true,scene:'Intro',collection:'Managed'};
test('stream start is refused on a stale confirmed scene at enqueue or delivery',()=>{
 const d=db(), state={...ready,streamCollection:'Managed'};
 obsBeat(d,{state:ready,ack:null},true,at);
 assert.equal(obsEnqueue(d,streamStart,()=>true,at).status,409);
 obsBeat(d,{state,ack:null},true,at+1);
 assert.equal(obsEnqueue(d,{...streamStart,scene:'Studio'},()=>true,at+1).status,409);
 assert.equal(obsEnqueue(d,streamStart,()=>true,at+1).status,202);
 assert.equal(obsBeat(d,{state:{...state,scene:'Studio'},ack:null},true,at+2),null);
 assert.equal(obsView(d,at+2).command.outcome,'rejected');
});
test('agent checks the scene and collection before issuing StartStream',async()=>{
 const calls=[];let scene='Studio', collection='Personal';
 const obs={request:async type=>{calls.push(type);return {
  GetStreamStatus:{outputActive:false},GetCurrentProgramScene:{currentProgramSceneName:scene},
  GetSceneCollectionList:{currentSceneCollectionName:collection}
 }[type];}};
 assert.equal(await execute(obs,streamStart,false),'rejected');
 assert.equal(calls.length,0);
 assert.equal(await execute(obs,streamStart,true),'rejected');
 scene='Intro';
 assert.equal(await execute(obs,streamStart,true),'rejected');
 assert.ok(!calls.includes('StartStream'));
 collection='Managed';
 assert.equal(await execute(obs,streamStart,true),'applied');
 assert.equal(calls.filter(x=>x==='StartStream').length,1);
});
