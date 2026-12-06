'use client';
import {useEffect,useState} from 'react';
import {sessionFetch} from './session-fetch';

type Privacy='private'|'unlisted'|'public';
const names:Record<Privacy,string>={private:'Privat',unlisted:'Nicht gelistet',public:'Öffentlich'};
type Upload={status:'uploading'|'uploaded'|'uncertain';videoId:string|null;privacy:Privacy|null};
type State={enabled:boolean;granted:boolean;upload:Upload|null};
export function YouTubeUploadPanel({id,version,channel}:{id:string;version:number;channel:string}){
 const path='/api/social/'+encodeURIComponent(id)+'/youtube';
 const [data,setData]=useState<State|null>(null),[privacy,setPrivacy]=useState<Privacy>('private'),[kids,setKids]=useState(''),[ai,setAi]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{
  const ctrl=new AbortController();
  void sessionFetch(path,{cache:'no-store',signal:ctrl.signal}).then(r=>r.ok?r.json():null).then(x=>{if(x&&!ctrl.signal.aborted)setData(x);}).catch(()=>{});
  return()=>ctrl.abort();
 },[path,version]);
 async function send(){
  if(!data?.granted||busy||data.upload||!kids||!ai)return;
  if(!window.confirm('Dieses Video jetzt zu „'+channel+'“ hochladen? Sichtbarkeit: '+names[privacy]+'.'))return;
  setBusy(true);setError('');
  try{
   const r=await sessionFetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirm:true,version,privacy,madeForKids:kids==='yes',syntheticMedia:ai==='yes'})});
   const x=await r.json().catch(()=>({}));
   if(!r.ok||!x.upload)throw Error(x.error||'Der Upload ist nicht bestätigt.');
   const uploaded=x.upload as Upload;setData(d=>d?{...d,upload:uploaded}:d);
  }catch(e){
   setError(e instanceof Error?e.message:'Der Upload ist nicht bestätigt.');
   const r=await sessionFetch(path,{cache:'no-store'}).catch(()=>null);
   if(r?.ok){const x=await r.json().catch(()=>null);if(x)setData(x);}
  }finally{setBusy(false);}
 }
 if(!data?.enabled&&!data?.upload)return null;
 const upload=data.upload;
 return <section aria-label="YouTube-Upload">
  <h3>YouTube-Upload</h3>
  {upload?.status==='uploaded'&&upload.videoId&&/^[A-Za-z0-9_-]{11}$/.test(upload.videoId)?<p>Von YouTube bestätigt{upload.privacy?' · '+names[upload.privacy]:''}. <a target="_blank" rel="noopener noreferrer" href={'https://studio.youtube.com/video/'+upload.videoId+'/edit'}>In YouTube Studio öffnen</a></p>:
   upload?<p role="status">{upload.status==='uploading'?'Ein Upload wurde gestartet.':'YouTube hat den Upload nicht eindeutig bestätigt.'} Prüfe YouTube Studio, bevor du einen weiteren Upload startest.</p>:
   !data.granted?<p>Aktiviere für diesen Kanal unter „Kanäle“ zuerst „YouTube-Upload freigeben“. Der Lesezugriff reicht dafür nicht.</p>:
   <fieldset disabled={busy}>
    <legend>Freigabe für {channel}</legend>
    <label>Sichtbarkeit<select value={privacy} onChange={e=>setPrivacy(e.target.value as Privacy)}><option value="private">Privat</option><option value="unlisted">Nicht gelistet</option><option value="public">Öffentlich</option></select></label>
    <label>Für Kinder erstellt?<select value={kids} onChange={e=>setKids(e.target.value)}><option value="">Bitte auswählen</option><option value="no">Nein</option><option value="yes">Ja</option></select></label>
    <label>Realistisch KI-generiert oder wesentlich verändert?<select value={ai} onChange={e=>setAi(e.target.value)}><option value="">Bitte auswählen</option><option value="no">Nein</option><option value="yes">Ja, auf YouTube kennzeichnen</option></select></label>
    <button className="primary" type="button" disabled={!kids||!ai||busy} onClick={()=>void send()}>{busy?'Upload läuft …':privacy==='public'?'Auf YouTube veröffentlichen':'Zu YouTube hochladen'}</button>
   </fieldset>}
  {error&&<p role="alert">{error}</p>}
 </section>;
}
