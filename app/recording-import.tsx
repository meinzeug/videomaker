'use client';
import {useEffect,useRef,useState} from 'react';
import {Upload} from 'lucide-react';
import {inspectRecordingImport} from '@/lib/recording-import';
import {recordingReceiptMatches,sha256Blob} from '@/lib/blob-digest';

type Draft={file:File;id:string;mime:'video/mp4'|'video/webm';sha256?:string};
type Props={projectId:string;onImported:()=>Promise<void>;onOpenEditor?:()=>void};
export default function RecordingImport({projectId,onImported,onOpenEditor}:Props){
 const [draft,setDraft]=useState<Draft|null>(null),[checking,setChecking]=useState(false),[busy,setBusy]=useState(false),[progress,setProgress]=useState<number|null>(null),[saved,setSaved]=useState(false),[note,setNote]=useState(''),[error,setError]=useState('');
 const input=useRef<HTMLInputElement>(null), alive=useRef(false), checkVersion=useRef(0), locked=useRef(false), cancelled=useRef(false), pending=useRef<XMLHttpRequest|null>(null);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;cancelled.current=true;checkVersion.current++;pending.current?.abort();};},[]);
 async function choose(file:File|null){
  if(locked.current)return;
  const version=++checkVersion.current;setError('');setNote('');setSaved(false);setDraft(null);
  if(!file){setChecking(false);return;}
  setChecking(true);
  try{
   const mime=await inspectRecordingImport(file);
   if(alive.current&&version===checkVersion.current)setDraft({file,id:crypto.randomUUID(),mime});
  }catch(e){if(alive.current&&version===checkVersion.current)setError(e instanceof Error?e.message:'Datei konnte nicht geprüft werden.');}
  finally{if(alive.current&&version===checkVersion.current)setChecking(false);}
 }
 async function upload(){
  if(!draft||locked.current)return;
  locked.current=true;cancelled.current=false;setBusy(true);setError('');setNote('');setProgress(null);
  try{
   const digest=draft.sha256||await sha256Blob(draft.file,()=>cancelled.current||!alive.current);
   if(cancelled.current||!alive.current)return;
   setDraft({...draft,sha256:digest});
   await new Promise<void>((resolve,reject)=>{
    const req=new XMLHttpRequest();pending.current=req;
    req.open('POST',`/api/projects/${encodeURIComponent(projectId)}/recordings`);
    req.setRequestHeader('Content-Type',draft.mime);req.setRequestHeader('X-Recording-Id',draft.id);req.setRequestHeader('X-Content-SHA256',digest);
    req.upload.onprogress=event=>{if(alive.current&&event.lengthComputable)setProgress(Math.round(event.loaded/event.total*100));};
    req.onabort=()=>reject(new Error('Übertragung abgebrochen. Prüfe vor einem erneuten Import die Aufnahmeliste.'));
    req.onerror=()=>reject(new Error('Verbindung unterbrochen. Ein erneuter Versuch verwendet dieselbe Aufnahme-ID.'));
    req.onload=()=>{
     let body:unknown;try{body=JSON.parse(req.responseText);}catch{}
     if(req.status>=200&&req.status<300&&recordingReceiptMatches(body,{id:draft.id,projectId,sizeBytes:draft.file.size,sha256:digest})){resolve();return;}
     const detail=body&&typeof body==='object'&&'error' in body&&typeof body.error==='string'?body.error:'Speicherung wurde nicht bestätigt. Bitte erneut versuchen.';
     reject(new Error(detail));
    };
    req.send(draft.file);
   });
   if(!alive.current)return;
   setSaved(true);setDraft(null);if(input.current)input.current.value='';
   setNote('Aufnahme bei diesem Skript gespeichert. Das Original bleibt auf deinem Gerät.');
   try{await onImported();}catch{if(alive.current)setNote('Aufnahme gespeichert. Bitte lade die Seite neu, falls sie noch nicht in der Liste steht.');}
  }catch(e){
   if(alive.current)setError(e instanceof Error?e.message:'Import fehlgeschlagen.');
  }finally{
   locked.current=false;pending.current=null;
   if(alive.current){setBusy(false);setProgress(null);}
  }
 }
 function cancel(){cancelled.current=true;pending.current?.abort();if(!pending.current)setNote('Dateiprüfung abgebrochen.');}
 return <div className="recording-import">
  <label htmlFor={`recording-import-${projectId}`}>Vorhandenes Video importieren</label>
  <p>Wähle eine MP4 oder WebM bis 1 GB, etwa eine exportierte OBS-Aufnahme. Nur diese Datei wird an dieses Skript gesendet.</p>
  <div className="recording-import-actions">
   <input ref={input} id={`recording-import-${projectId}`} type="file" accept=".mp4,.webm,video/mp4,video/webm"
     disabled={busy} onChange={event=>void choose(event.target.files?.[0]||null)}/>
   {draft&&<button type="button" className="secondary-action" onClick={()=>void upload()} disabled={checking||busy}><Upload size={15}/>Bei diesem Skript speichern</button>}
   {busy&&!saved&&<button type="button" className="recorder-text-button" onClick={cancel}>Import abbrechen</button>}
   {saved&&onOpenEditor&&<button type="button" className="secondary-action" onClick={onOpenEditor}>Zum Videoeditor</button>}
  </div>
  {checking&&<p role="status">Videoformat prüfen …</p>}
  {busy&&<p role="status">{progress===null?'Datei wird geprüft …':progress===100?'Server prüft die Aufnahme …':`Aufnahme übertragen: ${progress} %`}</p>}
  {note&&<p role="status">{note}</p>}
  {error&&<p className="visual-error" role="alert">{error}</p>}
 </div>;
}
