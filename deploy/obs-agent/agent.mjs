import {createHash,randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {makeStatusReporter} from './status-local.mjs';
import {runLocalLayout} from './layout-local.mjs';
import {runSceneEdit,sceneEditorState,SceneEditRejected} from './scene-editor.mjs';

const sha=value=>createHash('sha256').update(value).digest('base64');
export const obsAuth=(password,salt,challenge)=>sha(sha(password+salt)+challenge);
const commandId=/^[0-9a-f-]{36}$/;
const controlled=new Set(['GetSceneList','GetRecordStatus','GetStreamStatus','SetCurrentProgramScene','StartRecord','StopRecord','StartStream','StopStream',
 'GetVirtualCamStatus','GetProfileList','CreateProfile','SetCurrentProfile','GetSceneCollectionList','CreateSceneCollection','SetCurrentSceneCollection',
 'GetVideoSettings','SetVideoSettings','GetCurrentProgramScene','GetInputKindList','CreateScene','GetSceneItemList','CreateInput','GetInputSettings','SetInputSettings',
 'SetSceneItemTransform','SetSceneItemIndex','GetInputList','GetGroupList','GetGroupSceneItemList']);
class Rejected extends Error {}
export class Obs {
 #ws; #ready; #pending=new Map();
 constructor(url,password,timeout=3000){
  this.#ws=new WebSocket(url);
  this.#ready=new Promise((resolve,reject)=>{
   const deadline=setTimeout(()=>{reject(new Error('OBS-Zeitlimit'));this.close();},timeout);
   const abort=()=>{clearTimeout(deadline);reject(new Error('OBS nicht erreichbar'));for(const value of this.#pending.values())value.reject(new Error('OBS-Verbindung getrennt'));};
   this.#ws.addEventListener('close',abort,{once:true});
   this.#ws.addEventListener('error',abort,{once:true});
   this.#ws.addEventListener('message',({data})=>{
    try{
     const message=JSON.parse(data),d=message.d;
     if(message.op===0){
      const auth=d.authentication;
      this.#ws.send(JSON.stringify({op:1,d:{rpcVersion:1,eventSubscriptions:0,...(auth?{authentication:obsAuth(password,auth.salt,auth.challenge)}:{})}}));
     } else if(message.op===2){clearTimeout(deadline);resolve();}
     else if(message.op===7){
      const wait=this.#pending.get(d.requestId);
      if(wait) d.requestStatus.result?wait.resolve(d.responseData||{}):wait.reject(new Rejected('OBS hat den Befehl abgelehnt'));
     }
    }catch{this.close();}
   });
  });
 }
 close(){if(this.#ws.readyState<2)this.#ws.close();}
 async request(requestType,requestData={}){
  if(!controlled.has(requestType))throw new Rejected('Nicht erlaubter OBS-Befehl');
  await this.#ready;
  const requestId=randomUUID();
  let deadline;
  try{
   return await new Promise((resolve,reject)=>{
    deadline=setTimeout(()=>reject(new Error('Keine OBS-Antwort')),3000);
    this.#pending.set(requestId,{resolve,reject});
    this.#ws.send(JSON.stringify({op:6,d:{requestId,requestType,requestData}}));
   });
  }finally{clearTimeout(deadline);this.#pending.delete(requestId);}
 }
 async snapshot(allowStream=false,allowSceneEdit=false){
  const [s,r,t]=await Promise.all([this.request('GetSceneList'),this.request('GetRecordStatus'),this.request('GetStreamStatus')]);
  const scene=s.currentProgramSceneName;
  if(typeof scene!=='string'||!scene||typeof r.outputActive!=='boolean'||typeof t.outputActive!=='boolean')throw new Error('Unvollständiger OBS-Status');
  let streamCollection;
  if(allowStream)try{
   const {currentSceneCollectionName}=await this.request('GetSceneCollectionList');
   if(typeof currentSceneCollectionName==='string'&&currentSceneCollectionName)streamCollection=currentSceneCollectionName;
  }catch{}
  const sceneEditor=allowSceneEdit?await sceneEditorState(this,s.scenes):null;
  return {connected:true,layoutEnabled:true,streamCollection,...(sceneEditor?{sceneEditor}:{}),scene,scenes:[...new Set([scene,...s.scenes.map(v=>v.sceneName)])].slice(0,150),recording:r.outputActive,streaming:t.outputActive};
 }
}
export async function execute(obs,cmd,allowStream,allowSceneEdit=false){
 try{
  if(cmd?.type==='sceneEdit'){
   if(!allowSceneEdit)return 'rejected';
   await runSceneEdit(obs,cmd);
  }else if(cmd?.type==='layout'&&['vertical','landscape'].includes(cmd.format)){
   await runLocalLayout(obs,{format:cmd.format,brand:cmd.brand,title:cmd.title,byline:cmd.byline,activate:true});
  }else if(cmd?.type==='scene' && typeof cmd.scene==='string' && cmd.scene.length<=256 && cmd.scene.length>0){
   const current=await obs.request('GetSceneList');
   if(!current.scenes.some(s=>s.sceneName===cmd.scene))return 'rejected';
   if(current.currentProgramSceneName!==cmd.scene)await obs.request('SetCurrentProgramScene',{sceneName:cmd.scene});
  }else if(cmd?.type==='stream'&&allowStream&&typeof cmd.active==='boolean'){
   if(cmd.active&&(cmd.confirmLive!==true||typeof cmd.scene!=='string'||typeof cmd.collection!=='string'))return 'rejected';
   const status=await obs.request('GetStreamStatus');
   if(typeof status.outputActive!=='boolean')return 'uncertain';
   if(cmd.active){
    if(status.outputActive)return 'rejected';
    const program=await obs.request('GetCurrentProgramScene');
    const currentProgramSceneName=program.sceneName??program.currentProgramSceneName;
    const {currentSceneCollectionName}=await obs.request('GetSceneCollectionList');
    if(currentProgramSceneName!==cmd.scene||currentSceneCollectionName!==cmd.collection)return 'rejected';
    await obs.request('StartStream');
   }else if(status.outputActive){
    await obs.request('StopStream');
   }
  }else if(cmd?.type==='record'&&typeof cmd.active==='boolean'){
   const current=await obs.request('GetRecordStatus');
   if(typeof current.outputActive!=='boolean')return 'uncertain';
   if(current.outputActive!==cmd.active)await obs.request(cmd.active?'StartRecord':'StopRecord');
  }else return 'rejected';
  return 'applied';
 }catch(error){ return (error instanceof Rejected||error instanceof SceneEditRejected)?'rejected':'uncertain'; }
}

export function configuration(env=process.env){
 const base=new URL(env.OBS_AGENT_SERVER||'');
 const local=new URL(env.OBS_AGENT_OBS_URL||'ws://127.0.0.1:4455');
 const loopback=hostname=>['127.0.0.1','[::1]','localhost'].includes(hostname);
 if((base.protocol!=='https:'&&!(base.protocol==='http:'&&loopback(base.hostname)))||base.username||base.password||base.pathname!=='/'||base.search||base.hash)throw new Error('HTTPS-Serveradresse erforderlich.');
 if(local.protocol!=='ws:'||!loopback(local.hostname)||local.username||local.password||local.pathname!=='/'||local.search||local.hash)throw new Error('OBS muss über localhost erreichbar sein.');
 if(!/^[A-Za-z0-9_-]{43,128}$/.test(env.OBS_AGENT_TOKEN||''))throw new Error('OBS-Agent-Token fehlt.');
 return {endpoint:new URL('/api/obs/agent',base),local:local.href,token:env.OBS_AGENT_TOKEN,password:env.OBS_AGENT_OBS_PASSWORD||'',allowStream:env.OBS_ALLOW_STREAM==='1',allowSceneEdit:env.OBS_SCENE_EDITOR==='1'};
}
async function run(){
 const supplied=process.argv[2];
 if(supplied==='--config'&&process.argv[3])process.loadEnvFile(process.argv[3]);
 if(process.argv.includes('--check-config')){configuration();console.log('Konfiguration gültig.');return;}
 const cfg=configuration();
 const report=makeStatusReporter(process.env.XDG_RUNTIME_DIR);
 let ack=null,running=true,lastError=null;
 process.on('SIGTERM',()=>{running=false;});process.on('SIGINT',()=>{running=false;});
 while(running){
  const obs=new Obs(cfg.local,cfg.password);
  let state={connected:false};
  try{
   try{state=await obs.snapshot(cfg.allowStream,cfg.allowSceneEdit);}catch{}
   const response=await fetch(cfg.endpoint,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json',Authorization:'Bearer '+cfg.token},body:JSON.stringify({state,ack}),signal:AbortSignal.timeout(5000)});
   if(!response.ok)throw new Error('Serverstatus '+response.status);
   const value=await response.json();
   if(!value||typeof value!=='object'||Array.isArray(value)||!Object.hasOwn(value,'next'))throw new Error('Unvollständige Agentenantwort');
   await report(true,state.connected);
   ack=null;
   if(value.next&&commandId.test(value.next.id))ack={id:value.next.id,outcome:running&&state.connected?await execute(obs,value.next.command,cfg.allowStream,cfg.allowSceneEdit):'rejected'};
   if(lastError)console.log('Serververbindung wiederhergestellt.');
   lastError=null;
  }catch(error){
   await report(false,state.connected);
   const msg=error instanceof Error?error.message:'Nicht erreichbar';
   if(lastError!==msg)console.error('OBS-Agent: '+msg);
   lastError=msg;
  }finally{obs.close();}
  if(running)await delay(lastError?5000:2000);
 }
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)run().catch(error=>{console.error(error.message);process.exitCode=1;});
