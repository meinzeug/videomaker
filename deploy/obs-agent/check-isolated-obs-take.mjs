import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {Obs} from './agent.mjs';
import {sealStoppedTake} from './take-seal.mjs';

const dir=process.env.FIXTURE_ROOT, take=process.env.FIXTURE_TAKE, password=process.env.FIXTURE_PASSWORD;
assert.ok(dir&&take&&password);
let obs;
try{
 for(let i=0;i<25;i++){
  obs=new Obs('ws://127.0.0.1:4455',password,1200);
  try{const state=await obs.snapshot(); assert.equal(state.scene,'Fixture');assert.equal(state.recording,false);assert.equal(state.streaming,false);break;}
  catch(err){obs.close();obs=null;if(i===24)throw err;await delay(400);}
 }
 const status=async want=>{for(let i=0;i<30;i++){
  if((await obs.request('GetRecordStatus')).outputActive===want)return;
  await delay(150);
 }throw Error('Aufnahmestatus wurde nicht bestätigt.');};
 await obs.request('CreateInput',{sceneName:'Fixture',inputName:'Synthetic blue',inputKind:'color_source_v3',inputSettings:{color:0xffe86e1e,width:360,height:640},sceneItemEnabled:true});
 await obs.request('CreateInput',{sceneName:'Fixture',inputName:'Synthetic reference audio',inputKind:'ffmpeg_source',inputSettings:{is_local_file:true,local_file:join(dir,'tone.wav'),looping:true},sceneItemEnabled:true});
 assert.equal((await obs.request('GetProfileList')).currentProfileName,'Fixture');
 await obs.request('StartRecord');
 await status(true);
 await delay(1100);
 const {outputPath}=await obs.request('StopRecord');
 await status(false);
 assert.equal((await obs.request('GetStreamStatus')).outputActive,false);
 const active=await sealStoppedTake(join(dir,'takes'),take,outputPath);
 try{
  assert.equal(active.seal.mime,'video/mp4');
  assert.ok(active.seal.sizeBytes>0);
  for(let n=0;n<2;n++){
   const h=createHash('sha256');let bytes=0;
   for await (const chunk of await active.openBody()){h.update(chunk);bytes+=chunk.length;}
   assert.equal(h.digest('hex'),active.seal.sha256);
   assert.equal(bytes,active.seal.sizeBytes);
  }
  await pipeline(await active.openBody(),createWriteStream(join(dir,'confirmed.mp4'),{flags:'wx',mode:0o600}));
  console.log('Echtes isoliertes OBS Start/Stopp, exakter Take und Byte-Integrität bei Wiederholung bestätigt.');
 }finally{await active.close();}
}finally{obs?.close();}
