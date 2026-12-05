'use client';
import {useEffect,useRef,useState} from 'react';
import {sessionFetch} from './session-fetch';

type Phase='reserved'|'starting'|'recording'|'stop_pending'|'stopping'|'ready'|'imported'|'expired'|'uncertain';
type View={enabled:boolean;online?:boolean;isolatedReady?:boolean;take?:{id:string;phase:Phase}|null};
const labels:Record<Phase,string>={
 reserved:'Wartet auf den getrennten Recorder',starting:'OBS bereitet die Aufnahme vor',
 recording:'Aufnahme läuft',stop_pending:'Stopp wartet auf den Recorder',stopping:'OBS beendet die Aufnahme',
 ready:'Aufnahme wird dem Skript zugeordnet',imported:'Aufnahme ist bei diesem Skript gespeichert',
 expired:'Auftrag wurde vor dem Start beendet',uncertain:'Status ungeklärt. Keine weitere Aufnahme automatisch gestartet.',
};
const settled=new Set<Phase>(['expired','imported']);
type Props={projectId:string;onCue:(cue:string)=>void;onOpenEditor:()=>void};
export default function ObsProjectTake({projectId,onCue,onOpenEditor}:Props){
 const [view,setView]=useState<View|null>(null),[pending,setPending]=useState(false),[error,setError]=useState('');
 const run=useRef(false),revision=useRef(0),localStart=useRef<string|null>(null),mounted=useRef(false);
 const url='/api/projects/'+encodeURIComponent(projectId)+'/obs-take';
 const phase=view?.take?.phase;
 useEffect(()=>{
  mounted.current=true;
  const controller=new AbortController();
  let timer:ReturnType<typeof setTimeout>;
  const poll=async()=>{
   const before=revision.current;
   let repeat=true;
   try{
    const response=await fetch(url,{cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(4500)])});
    if(response.status===401){repeat=false;if(mounted.current)setView(null);return;}
    if(!response.ok)throw Error();
    const next=await response.json() as View;
    if(mounted.current&&before===revision.current&&!run.current)setView(next);
    if(!next.enabled)repeat=false;
   }catch{
    if(mounted.current&&before===revision.current&&!run.current)setView(v=>v?.enabled?{...v,online:false,isolatedReady:false}:null);
   }finally{if(!controller.signal.aborted&&repeat)timer=setTimeout(poll,1200);}
  };
  void poll();
  return()=>{mounted.current=false;controller.abort();clearTimeout(timer);onCue('');};
 },[url,onCue]);
 useEffect(()=>{
  if(!view||localStart.current!==view.take?.id){return;}
  if(phase==='recording'&&view.online)onCue('Jetzt sprechen');
  else if(phase==='reserved'||phase==='starting')onCue('Aufnahme wird vorbereitet …');
  else onCue('');
 },[phase,view,onCue]);
 async function command(type:'start'|'stop'){
  if(run.current)return;
  run.current=true;revision.current++;setPending(true);setError('');
  try{
   const response=await sessionFetch(url,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(type==='start'?{type}:{type,id:view?.take?.id}),signal:AbortSignal.timeout(8500)});
   const value=await response.json();
   if(!response.ok)throw Error(value.error||'Auftrag nicht bestätigt.');
   if(!mounted.current)return;
   if(type==='start')localStart.current=value.id;
   setView(v=>v?{...v,take:{id:value.id,phase:value.phase}}:v);
  }catch(e){if(mounted.current)setError(e instanceof Error?e.message:'Auftrag nicht bestätigt. Bitte Status prüfen.');}
  finally{run.current=false;revision.current++;if(mounted.current)setPending(false);}
 }
 if(!view?.enabled)return null;
 const canStart=view.online&&view.isolatedReady&&(!phase||settled.has(phase));
 const canStop=phase==='reserved'||(view.online&&phase==='recording');
 return <section className="panel obs-project-take" aria-label="OBS-Projektaufnahme">
  <h2>OBS-Projektaufnahme</h2>
  <p>Der getrennte Recorder nimmt für dieses Skript auf. Kein Livestream.</p>
  <p role="status">{!view.online?'Recorder nicht erreichbar. ':''}{phase?(!view.online?'Letzter Stand: ':'')+labels[phase]:view.isolatedReady?'Bereit für eine neue Aufnahme.':'Getrennter Recorder nicht bereit.'}</p>
  {(!phase||settled.has(phase))&&<button type="button" className="primary" disabled={!canStart||pending}
   onClick={()=>void command('start')}>Projektaufnahme starten</button>}
  {canStop&&<button type="button" className="secondary-action" disabled={pending}
   onClick={()=>void command('stop')}>{phase==='reserved'?'Startauftrag abbrechen':'Projektaufnahme stoppen'}</button>}
  {phase==='imported'&&<button type="button" className="secondary-action" onClick={onOpenEditor}>Zum Videoeditor</button>}
  {error&&<p role="alert">{error}</p>}
 </section>;
}
