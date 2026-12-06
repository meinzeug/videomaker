'use client';
import {useEffect,useState} from 'react';
import {ExternalLink,Link2,RefreshCw,Unlink} from 'lucide-react';
import {sessionFetch} from './session-fetch';

type Identity={youtubeId:string;title:string;handle:string;connectedAt:string};
type Connection={configured:boolean;connection:Identity|null;uploadEnabled:boolean;uploadGranted:boolean};
export type YoutubeReturn={channelId?:string;code:string};
export function youtubeMessage(code:string){
 const labels:Record<string,string>={connected:'YouTube-Kanal verbunden.',cancelled:'Die Google-Freigabe wurde abgebrochen.',expired:'Die Sitzung oder Google-Freigabe ist abgelaufen. Starte die Verbindung erneut.',channel_mismatch:'Der gewählte Google-Kanal stimmt nicht eindeutig mit der gespeicherten Kennung überein. Prüfe Konto und @Handle oder verwende die YouTube-Kanal-ID.',channel_missing:'Für dieses Google-Konto wurde kein passender YouTube-Kanal gefunden.',already_linked:'Dieser YouTube-Kanal ist schon mit einem anderen Studio-Kanal verbunden.',not_configured:'Für Videomaker ist noch keine eigene Google-Anmeldung eingerichtet.',failed:'YouTube konnte die Verbindung nicht bestätigen. Bitte prüfe die Google-Freigabe und versuche es erneut.'};
 return Object.hasOwn(labels,code)?labels[code]:labels.failed;
}
async function request(path:string,options:RequestInit={}){
 const response=await sessionFetch(path,{cache:'no-store',...options});
 const value=await response.json().catch(()=>({code:'failed'}));
 if(!response.ok)throw Error(youtubeMessage(value.code));
 return value;
}
export function YouTubeConnection({channelId,compact=false,result}:{channelId:string;compact?:boolean;result?:YoutubeReturn|null}){
 const path='/api/channels/'+encodeURIComponent(channelId)+'/youtube';
 const [data,setData]=useState<Connection|null>(null),[busy,setBusy]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('');
 useEffect(()=>{
  const ctrl=new AbortController();
  void request(path,{signal:ctrl.signal}).then(value=>{if(!ctrl.signal.aborted)setData(value);}).catch(e=>{if(!ctrl.signal.aborted)setError(e.message);});
  return()=>ctrl.abort();
 },[path,result?.code]);
 async function run(action:'connect'|'upload'|'check'|'disconnect'){
  if(busy)return;
  if(action==='disconnect'&&!confirm('YouTube-Verbindung nur aus Videomaker entfernen? Videos und Kanäle bleiben unverändert.'))return;
  setBusy(action);setError('');setNotice('');
  try{
   if(action==='connect'||action==='upload'){
    const {url}=await request('/api/channels/youtube/start',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({channelId,purpose:action==='upload'?'upload':'read'})});
    const redirect=new URL(url);
    if(redirect.origin!=='https://accounts.google.com'||redirect.pathname!=='/o/oauth2/v2/auth')throw Error(youtubeMessage('failed'));
    window.location.assign(redirect.toString());return;
   }
   if(action==='disconnect'){await request(path,{method:'DELETE'});setData(d=>d?{...d,connection:null,uploadGranted:false}:d);setNotice('Verbindung aus dem Studio entfernt.');}
   else{const next=await request(path,{method:'POST'});setData(d=>d?{...d,connection:next.connection}:d);setNotice('Google hat den verbundenen Kanal bestätigt.');}
  }catch(e){setError(e instanceof Error?e.message:youtubeMessage('failed'));}
  finally{setBusy('');}
 }
 if(compact)return <div onClick={e=>e.stopPropagation()} style={{display:'grid',gap:6}}>
  {data?.connection?<span className="channel-tag on">YouTube verbunden</span>:data?.configured?<button type="button" className="secondary-action" disabled={!!busy} onClick={()=>void run('connect')}><Link2 size={15} aria-hidden="true"/> YouTube verbinden</button>:<span className="muted">{data?'Google-Setup fehlt':'YouTube'}</span>}
  {error&&<small role="alert">{error}</small>}
 </div>;
 const connection=data?.connection;
 return <section className="panel" aria-labelledby="yt-connection-title" style={{display:'grid',gap:12,marginBottom:16}}>
  <p className="eyebrow">PLATTFORMKONTO</p><h2 id="yt-connection-title">YouTube-Verbindung<span>.</span></h2>
  {!data&&!error&&<p role="status">Verbindung wird geladen …</p>}
  {data&&!data.configured&&<p className="muted">Das Studio ist vorbereitet. Die Google-Anmeldung muss für diese Installation einmal eingerichtet werden.</p>}
  {connection?<div style={{display:'grid',gap:7}}><strong>{connection.title}{connection.handle?' · '+connection.handle:''}</strong><p><a href={'https://www.youtube.com/channel/'+connection.youtubeId} target="_blank" rel="noopener noreferrer">Bestätigten YouTube-Kanal öffnen <ExternalLink size={14} aria-hidden="true"/></a></p><p className="muted">{data?.uploadGranted?'Upload separat freigegeben. Ein Upload startet erst nach deiner Bestätigung in der Social-Zentrale.':'Lesezugriff. Der Upload braucht eine separate Google-Freigabe.'}</p></div>:data?.configured&&<p className="muted">Wähle bei Google deinen YouTube-Kanal und bestätige den Lesezugriff.</p>}
  <div className="heading-actions">
   {data?.configured&&!connection&&<button className="primary" type="button" onClick={()=>void run('connect')} disabled={!!busy}><Link2 size={17} aria-hidden="true"/> YouTube verbinden</button>}
   {connection&&data?.uploadEnabled&&!data.uploadGranted&&<button className="primary" type="button" onClick={()=>void run('upload')} disabled={!!busy}>YouTube-Upload freigeben</button>}
   {connection&&data?.configured&&<><button className="secondary-action" type="button" onClick={()=>void run('check')} disabled={!!busy}><RefreshCw size={16} aria-hidden="true"/> Verbindung prüfen</button><button className="secondary-action" type="button" onClick={()=>void run('connect')} disabled={!!busy}>Erneut verbinden</button></>}
   {connection&&<button className="secondary-action" type="button" onClick={()=>void run('disconnect')} disabled={!!busy}><Unlink size={16} aria-hidden="true"/> Aus Videomaker trennen</button>}
  </div>
  {notice&&<p role="status">{notice}</p>}{error&&<p role="alert" className="error">{error}</p>}
 </section>;
}
