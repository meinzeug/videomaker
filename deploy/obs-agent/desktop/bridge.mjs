import {homedir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {Obs, configuration} from '../agent.mjs';

export const parse = args => {
 if (args.length===1 && args[0]==='status') return {type:'status'};
 if ((args.length===3 || (args.length===4 && args[3]==='--live-confirmed')) && args[0]==='scene' && args[1]==='--name' &&
     typeof args[2]==='string' && args[2].length>0 && args[2].length<=256 && !/[\x00-\x1f]/.test(args[2]))
  return {type:'scene',name:args[2],liveConfirmed:args.length===4};
 if (args.length===2 && args[0]==='record' && ['start','stop'].includes(args[1]))
  return {type:'record',active:args[1]==='start'};
 return null;
};

export async function control(obs,cmd){
 if(cmd.type==='status')return obs.snapshot();
 if(cmd.type==='scene'){
  const before=await obs.request('GetSceneList');
  if(!Array.isArray(before.scenes)||!before.scenes.some(x=>x.sceneName===cmd.name))throw Error('Szene ist nicht mehr verfügbar.');
  if(before.currentProgramSceneName!==cmd.name){
   const {outputActive}=await obs.request('GetStreamStatus');
   if(typeof outputActive!=='boolean'||(outputActive&&!cmd.liveConfirmed))throw Error('Livestream-Status geändert. Vorgang erneut bestätigen.');
   await obs.request('SetCurrentProgramScene',{sceneName:cmd.name});
  }
  const after=await obs.snapshot();
  if(after.scene!==cmd.name)throw Error('Szenenwechsel nicht bestätigt. Bitte Status prüfen.');
  return after;
 }
 if(cmd.type==='record' && typeof cmd.active==='boolean'){
  const {outputActive}=await obs.request('GetRecordStatus');
  if(typeof outputActive!=='boolean')throw Error('OBS-Aufnahmestatus unbekannt.');
  if(outputActive!==cmd.active)await obs.request(cmd.active?'StartRecord':'StopRecord');
  const after=await obs.snapshot();
  if(after.recording!==cmd.active)throw Error('Aufnahmestatus nicht bestätigt. Bitte Status prüfen.');
  return after;
 }
 throw Error('Befehl nicht erlaubt.');
}

export async function main(args){
 const cmd=parse(args);
 if(!cmd){console.log(JSON.stringify({ok:false,error:'Befehl nicht erlaubt.'}));return false;}
 let cfg;
 try{
  // The trusted per-user agent config is read by this process only. Neither credential is returned.
  process.loadEnvFile(join(homedir(),'.config','videomaker-obs','agent.env'));
  cfg=configuration();
 }catch{
  console.log(JSON.stringify({ok:false,error:'Lokale Agentenkonfiguration nicht verfügbar.'}));return false;
 }
 const dashboard=cfg.endpoint.origin;
 const obs=new Obs(cfg.local,cfg.password);
 try{
  const {scene,scenes,recording,streaming}=await control(obs,cmd);
  console.log(JSON.stringify({ok:true,state:{scene,scenes,recording,streaming},dashboard}));
  return true;
 }catch{
  console.log(JSON.stringify({ok:false,error:cmd.type==='status'?'OBS lokal nicht erreichbar.':'OBS-Befehl nicht bestätigt. Bitte Status prüfen.',dashboard}));
  return false;
 }finally{obs.close();}
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 main(process.argv.slice(2)).then(ok=>{process.exitCode=ok?0:1;},()=>{
  console.log(JSON.stringify({ok:false,error:'Lokale OBS-Verbindung fehlgeschlagen.'}));process.exitCode=1;
 });
}
