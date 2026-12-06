'use client';

import {useEffect,useRef,useState} from 'react';
import {Clapperboard} from 'lucide-react';
import type {Project} from './studio-types';
import standalone from './editor/editor-shell.module.css';

export type EditorRecording={id:string;created_at:string;mime:string;size:number};
type Editor={importRecording(file:File):Promise<void>;destroy():void};
type EditorOptions={projectId:string;title:string;format:'vertical'|'landscape';onExport(blob:Blob,mime:string):Promise<void>};
type Engine={mountStudioEditor(host:HTMLElement,options:EditorOptions):Promise<Editor>};
type Manifest={entry:string;styles:string[];version:string};
type EditorFormat='vertical'|'landscape';
type Shell=Window & {VideomakerEditor?:Engine};
const assetPath=/^assets\/[a-zA-Z0-9._-]+\.(?:js|css)$/;
const assetBase='/editor-assets/';
let enginePromise:Promise<Engine>|undefined;
let queue:Promise<unknown>=Promise.resolve();
const date=new Intl.DateTimeFormat('de-DE',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Berlin'});

function loadEngine(){
 if(enginePromise)return enginePromise;
 enginePromise=(async()=>{
  const response=await fetch(assetBase+'studio.json',{cache:'no-store',redirect:'error'});
  if(!response.ok)throw new Error('Der neue Videoeditor konnte nicht geladen werden.');
  const manifest:Manifest=await response.json();
  if(!/^[a-f0-9]{40}$/.test(manifest.version)||!assetPath.test(manifest.entry)||!manifest.entry.endsWith('.js')||
      !Array.isArray(manifest.styles)||manifest.styles.some(path=>!assetPath.test(path)||!path.endsWith('.css')))throw new Error('Ungültige Editor-Version.');
  for(const path of manifest.styles){
   const url=assetBase+path;
   if(document.querySelector(`link[href="${url}"]`))continue;
   const link=document.createElement('link');
   link.rel='stylesheet';link.href=url;document.head.append(link);
  }
  const browser=window as Shell;
  if(!browser.VideomakerEditor){
   await new Promise<void>((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=assetBase+manifest.entry;script.type='module';
    script.onload=()=>resolve();
    script.onerror=()=>{script.remove();reject(new Error('Der neue Videoeditor konnte nicht geladen werden.'));};
    document.head.append(script);
   });
  }
  if(!browser.VideomakerEditor)throw new Error('Der Editor antwortet nicht.');
  return browser.VideomakerEditor;
 })().catch(error=>{enginePromise=undefined;throw error;});
 return enginePromise;
}

function oneAfterAnother<T>(run:()=>Promise<T>){
 const pending=queue.then(run,run);
 queue=pending.catch(()=>undefined);
 return pending;
}
// FreeCut's local workspace is shared across tabs. Keep only one writer at a
// time, including setup and teardown; the browser releases locks on tab close.
function claimWorkspace(signal:AbortSignal):Promise<()=>void>{
 if(!navigator.locks)return Promise.reject(new Error('Bitte öffne den Schnittplatz in einem aktuellen Chrome- oder Edge-Browser.'));
 return new Promise((resolve,reject)=>{
  void navigator.locks.request('videomaker-editor-workspace-v1',{ifAvailable:true},lock=>{
   if(signal.aborted){resolve(()=>{});return;}
   if(!lock){reject(new Error('Der Schnittplatz ist schon in einem anderen Tab geöffnet. Schließe ihn dort und versuche es erneut.'));return;}
   return new Promise<void>(release=>resolve(release));
  }).catch(reject);
 });
}
function recordingsPath(id:string){return `/api/projects/${encodeURIComponent(id)}/recordings`;}

export default function VideoEditor({projects,initialProjectId}:{projects:Project[];initialProjectId?:string}){
 const [projectId,setProjectId]=useState(initialProjectId||'');
 const selected=projects.find(project=>project.id===projectId);
 if(!projects.length)return <section className="video-editor-empty"><Clapperboard size={28}/><h2>Bereit für deinen Schnitt?</h2><p>Lege zuerst ein Skript an.</p></section>;
 return <section className="video-editor vm-editor">
  <div className="section-heading large"><div><p className="eyebrow">PRODUKTION</p><h1>Videoeditor<span>.</span></h1><p>Wähle dein Skript. Der Schnittplatz öffnet sich in einem eigenen Tab.</p></div></div>
  <div className="vm-editor-project"><label>Skript <select value={selected?.id||''} onChange={event=>setProjectId(event.target.value)}><option value="">Skript auswählen</option>{projects.map(project=><option key={project.id} value={project.id}>{project.title}</option>)}</select></label></div>
  {selected&&<EditorLaunch key={selected.id} projectId={selected.id}/>}
 </section>;
}

function EditorLaunch({projectId}:{projectId:string}){
 const [format,setFormat]=useState<EditorFormat>('vertical');
 const [recordingId,setRecordingId]=useState('');
 const [recordings,setRecordings]=useState<EditorRecording[]|null>(null);
 useEffect(()=>{
  const controller=new AbortController();
  fetch(recordingsPath(projectId),{cache:'no-store',signal:controller.signal,redirect:'error'}).then(async response=>{
   if(!response.ok)throw new Error('Aufnahmen sind nicht verfügbar.');
   const {recordings:items}=await response.json() as {recordings:EditorRecording[]};
   if(!controller.signal.aborted)setRecordings(items);
  }).catch(()=>{if(!controller.signal.aborted)setRecordings([]);});
  return()=>controller.abort();
 },[projectId]);
 const query=new URLSearchParams({format,...(recordingId?{recording:recordingId}:{})});
 return <div className="vm-editor-project">
  <label>Startformat <select value={format} onChange={event=>setFormat(event.target.value==='landscape'?'landscape':'vertical')}><option value="vertical">Hochformat 9:16</option><option value="landscape">Querformat 16:9</option></select></label>
  {!!recordings?.length&&<label>Aufnahme <select value={recordingId} onChange={event=>setRecordingId(event.target.value)}><option value="">Ohne Aufnahme öffnen</option>{recordings.map(recording=><option key={recording.id} value={recording.id}>{date.format(new Date(recording.created_at))} · {recording.mime==='video/mp4'?'MP4':'WebM'}</option>)}</select></label>}
  <a className="primary vm-editor-launch" href={`/editor/${encodeURIComponent(projectId)}?${query}`} target="_blank" rel="noopener noreferrer">Schnitt im neuen Tab öffnen</a>
 </div>;
}

async function projectRecording(recording:EditorRecording,endpoint:string,signal:AbortSignal){
 if(recording.size>1024**3||!['video/mp4','video/webm'].includes(recording.mime))throw new Error('Diese Aufnahme wird nicht unterstützt.');
 const response=await fetch(endpoint+'/'+encodeURIComponent(recording.id),{signal,cache:'no-store',redirect:'error'});
 if(!response.ok||response.headers.get('content-type')?.split(';')[0]!==recording.mime)throw new Error('Die Aufnahme konnte nicht geladen werden.');
 const blob=await response.blob();
 if(blob.size!==recording.size||signal.aborted)throw new Error('Die Aufnahme ist unvollständig.');
 return new File([blob],`Aufnahme-${recording.id}.${recording.mime==='video/mp4'?'mp4':'webm'}`,{type:recording.mime});
}

export function Workspace({project,initialFormat,initialRecording}:{project:Pick<Project,'id'|'title'>;initialFormat:EditorFormat;initialRecording?:EditorRecording}){
 const host=useRef<HTMLDivElement>(null),editor=useRef<Editor|null>(null);
 const [active,setActive]=useState<EditorFormat|null>(initialFormat);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const endpoint=recordingsPath(project.id);

 useEffect(()=>{
  if(!active)return;
  const container=host.current;
  if(!container)return;
  const controller=new AbortController();
  const receipts=new WeakMap<Blob,string>(),saved=new WeakSet<Blob>();
  let release:(()=>void)|undefined;
  setLoading(true);setError('');
  const pending=oneAfterAnother(async()=>{
   if(controller.signal.aborted)return;
   release=await claimWorkspace(controller.signal);
   if(controller.signal.aborted){release();return;}
   const engine=await loadEngine();
   if(controller.signal.aborted){release();return;}
   const instance=await engine.mountStudioEditor(container,{projectId:project.id,title:project.title,format:active,onExport:async(blob,mime)=>{
    if(controller.signal.aborted)throw new Error('Skript nicht mehr geöffnet.');
    if(saved.has(blob))return;
    if(!['video/mp4','video/webm'].includes(mime)||!blob.size||blob.size>1024**3)throw new Error('Bitte MP4 oder WebM bis 1 GB exportieren.');
    const id=receipts.get(blob)||crypto.randomUUID();
    receipts.set(blob,id);
    const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':mime,'X-Recording-Id':id},body:blob,redirect:'error',signal:controller.signal});
    const receipt=await response.json().catch(()=>null);
    if(!response.ok||receipt?.id!==id||receipt?.projectId!==project.id||receipt?.sizeBytes!==blob.size)
     throw new Error(receipt?.error||'Der Server hat den Export nicht bestätigt.');
    saved.add(blob);

   }});
   if(controller.signal.aborted){try{instance.destroy();}finally{release();}return;}
   editor.current=instance;setLoading(false);
   if(initialRecording){
    try{
     const file=await projectRecording(initialRecording,endpoint,controller.signal);
     if(!controller.signal.aborted)await instance.importRecording(file);
    }catch(error){
     if(!controller.signal.aborted)setError(error instanceof Error?error.message:'Import fehlgeschlagen.');
    }
   }
  });
  void pending.catch(failure=>{release?.();if(!controller.signal.aborted){setLoading(false);setError(failure instanceof Error?failure.message:'Der Editor konnte nicht gestartet werden.');setActive(null);}});
  return()=>{
   controller.abort();
   const instance=editor.current;
   editor.current=null;
   if(instance)try{instance.destroy();}finally{release?.();}
  };
 },[active,endpoint,initialRecording,project.id,project.title]);

 return <main className={standalone.shell} aria-label="FreeCut">
  {active&&<div className={`vm-freecut-scope ${standalone.surface}`} ref={host}/>}
  {loading&&<p className={standalone.start} role="status">FreeCut wird geladen …</p>}
  {error&&<div className={standalone.notice} role="alert">
   <span>{error}</span>
   {!active?<button type="button" onClick={()=>setActive(initialFormat)}>Erneut versuchen</button>:<button type="button" onClick={()=>setError('')}>Schließen</button>}
  </div>}
 </main>;
}
