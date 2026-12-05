import {homedir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {Obs, configuration} from '../agent.mjs';

export async function desktopStatus(obs){
 // One read request suffices to prove a successful authenticated local OBS link.
 const {outputActive}=await obs.request('GetRecordStatus');
 if(typeof outputActive!=='boolean')throw Error('OBS-Status nicht verfügbar.');
 return {connected:true};
}

export async function main(args){
 if(args.length!==1||args[0]!=='status'){
  console.log(JSON.stringify({ok:false,error:'Nur die Statusabfrage wird unterstützt.'}));return false;
 }
 let cfg;
 try{
  // Keep the normal agent credentials in this process only.
  process.loadEnvFile(join(homedir(),'.config','videomaker-obs','agent.env'));
  cfg=configuration();
 }catch{
  console.log(JSON.stringify({ok:false,error:'Lokale Agentenkonfiguration nicht verfügbar.'}));return false;
 }
 const dashboard=cfg.endpoint.origin;
 const obs=new Obs(cfg.local,cfg.password);
 try{
  const state=await desktopStatus(obs);
  console.log(JSON.stringify({ok:true,state,dashboard}));
  return true;
 }catch{
  console.log(JSON.stringify({ok:false,error:'OBS lokal nicht erreichbar.',dashboard}));
  return false;
 }finally{obs.close();}
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 main(process.argv.slice(2)).then(ok=>{process.exitCode=ok?0:1;},()=>{
  console.log(JSON.stringify({ok:false,error:'Lokale OBS-Verbindung fehlgeschlagen.'}));process.exitCode=1;
 });
}
