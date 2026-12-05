import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {desktopStatus} from '../deploy/obs-agent/desktop/bridge.mjs';

test('desktop status proves connectivity with one read-only request',async()=>{
 const calls=[];
 const reply=await desktopStatus({request:async type=>{calls.push(type);return {outputActive:true};}});
 assert.deepEqual(reply,{connected:true});
 assert.deepEqual(calls,['GetRecordStatus']);
 await assert.rejects(desktopStatus({request:async()=>({})}),/nicht verfügbar/);
});

test('desktop rejects all OBS mutation commands before loading config or opening a socket',()=>{
 const path=new URL('../deploy/obs-agent/desktop/bridge.mjs',import.meta.url);
 for(const args of [[],['scene','--name','Intro'],['record','start'],['record','stop'],['stream','start'],['status','extra']]){
  const run=spawnSync(process.execPath,[path.pathname,...args],{encoding:'utf8'});
  assert.equal(run.status,1);
  assert.deepEqual(JSON.parse(run.stdout),{ok:false,error:'Nur die Statusabfrage wird unterstützt.'});
  assert.equal(run.stderr,'');
 }
});
