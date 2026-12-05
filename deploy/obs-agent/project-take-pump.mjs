import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {uploadSealedTake} from './take-upload.mjs';

const validId=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const same=(a,b)=>a?.id===b?.id&&a?.projectId===b?.projectId;
function safeBase(value){
 const base=new URL(value);
 if((base.protocol!=='https:'&&!(base.protocol==='http:'&&['127.0.0.1','[::1]','localhost'].includes(base.hostname)))||
  base.username||base.password||base.pathname!=='/'||base.search||base.hash)throw Error('Aufnahmeserver unzulässig.');
 return base;
}

/** Stateful, single-owner agent bridge. All process control is through the injected isolated recorder. */
export function createObsTakePump({server,token,recorder,request=fetch,transfer=uploadSealedTake,now=Date.now,onFault=()=>{}}){
 const base=safeBase(server);
 if(!/^[A-Za-z0-9_-]{43,128}$/.test(token||''))throw Error('Recorder-Token fehlt.');
 if(recorder?.isolated!==true||typeof recorder.start!=='function'||typeof recorder.ready!=='function')throw Error('Kein exklusiver Recorder.');
 let generation=randomUUID(),current=null,inFlight=false,closed=false,lastSeen=now();
 const endpoint=new URL('/api/obs/agent/project-take',base);
 function fault(){try{onFault();}catch{}}
 async function abandon(take){
  if(current!==take||take.phase==='uncertain')return;
  take.phase='uncertain';take.report={type:'uncertain',...take.scope};
  take.controller.abort();
  try{await take.handle?.abort?.();}catch{}
  try{await take.source?.close?.();}catch{}
  fault();
 }
 function start(scope){
  const take={scope,phase:'starting',report:null,handle:null,source:null,controller:new AbortController()};
  current=take;
  void (async()=>{
   try{
    const handle=await recorder.start(scope,{signal:take.controller.signal});
    if(!handle||typeof handle.stop!=='function'||typeof handle.abort!=='function')throw Error('Recorder konnte nicht bestätigt werden.');
    if(closed||current!==take||take.phase!=='starting'){await handle.abort();return;}
    take.handle=handle;take.phase='recording';take.report={type:'started',...scope};
   }catch{await abandon(take);}
  })();
 }
 function stop(take){
  take.phase='stopping';
  void (async()=>{
   try{
    const source=await take.handle.stop();
    if(closed||current!==take||take.phase!=='stopping'){await source?.close?.();return;}
    if(!source?.seal||typeof source.openBody!=='function')throw Error('Recorder-Daten nicht bestätigt.');
    take.source=source;take.phase='sealed';take.report={type:'sealed',...take.scope,seal:source.seal};
   }catch{await abandon(take);}
  })();
 }
 function publish(take){
  take.phase='uploading';
  void (async()=>{
   for(const pause of [0,2000,5000]){
    if(pause)await delay(pause);
    if(closed||current!==take||take.phase!=='uploading')return;
    try{
     await transfer({server:base,token,projectId:take.scope.projectId,takeId:take.scope.id,source:take.source,request});
     await take.source.close();
     if(current===take)current=null;
     return;
    }catch{}
   }
   take.phase='upload_pending';
   try{await take.source.close();}catch{}
   fault(); // Preserve the original and never start a replacement take silently.
  })();
 }
 async function tick(){
  if(inFlight||closed)return;
  inFlight=true;
  const sent=current?.report||null;
  const at=now();
  try{
   if(at-lastSeen>=12000){
    if(current&&['starting','recording','stopping','sealed'].includes(current.phase))await abandon(current);
    // A disconnected process never regains authority for any old take.
    if(!current)generation=randomUUID();
   }
   const isolatedReady=!current&&await recorder.ready()===true;
   const body={generation,isolatedReady,report:current?.report||null};
   const res=await request(endpoint,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify(body),signal:AbortSignal.timeout(4500)});
   if(!res.ok)throw Error('Projektaufnahme-Status nicht bestätigt.');
   const result=await res.json();
   if(result?.accepted!==true){
    if(current&&['starting','recording','stopping','sealed'].includes(current.phase))await abandon(current);
    return;
   }
   lastSeen=now();
   if(sent&&current?.report===sent&&body.report===sent){
    current.report=null;
    if(sent.type==='sealed'&&current.phase==='sealed')publish(current);
   }
   const next=result.next;
   if(next&&validId.test(next.id||'')&&validId.test(next.projectId||'')){
    const scope={id:next.id,projectId:next.projectId};
    if(next.type==='start'&&isolatedReady&&!current&&!closed)start(scope);
    if(next.type==='stop'&&current?.phase==='recording'&&same(current.scope,scope)&&!closed)stop(current);
   }
  }catch{
   if(current&&now()-lastSeen>=12000&&['starting','recording','stopping','sealed'].includes(current.phase))await abandon(current);
  }finally{inFlight=false;}
 }
 async function close(){
  closed=true;
  if(current&&['starting','recording','stopping','sealed'].includes(current.phase))await abandon(current);
  else try{await current?.source?.close?.();}catch{}
 }
 return {tick,close};
}
