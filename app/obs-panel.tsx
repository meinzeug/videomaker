'use client';
import {useEffect,useState} from 'react';
import {sessionFetch} from './session-fetch';

type View={
 enabled:boolean; online?:boolean; allowStream?:boolean;
 state?:{connected:boolean;layoutEnabled?:boolean;scene?:string;scenes?:string[];recording?:boolean;streaming?:boolean}|null;
 command?:{id:string;phase:string;outcome:string|null}|null;
};
const labels:Record<string,string>={queued:'Wartet auf den Agenten',delivered:'An OBS übergeben',expired:'Vor der Übergabe abgelaufen',uncertain:'Ergebnis unbekannt. OBS-Status prüfen.',applied:'Von OBS bestätigt',rejected:'Von OBS nicht ausgeführt'};

export default function ObsPanel(){
 const [view,setView]=useState<View|null>(null),[busy,setBusy]=useState(false),[selected,setSelected]=useState(''),[error,setError]=useState('');
 const [layoutBrand,setLayoutBrand]=useState(''),[layoutTitle,setLayoutTitle]=useState(''),[layoutByline,setLayoutByline]=useState('');
 useEffect(()=>{
  let stopped=false; let timer:ReturnType<typeof setTimeout>;
  const tick=async()=>{
   try {
    const response=await fetch('/api/obs',{cache:'no-store',signal:AbortSignal.timeout(6000)});
    if(!stopped) setView(response.ok?await response.json():null);
   }catch{if(!stopped)setView(null);}
   finally{if(!stopped)timer=setTimeout(tick,2500);}
  };
  void tick();return()=>{stopped=true;clearTimeout(timer);};
 },[]);
 if(!view?.enabled)return null;
 const state=view.state;
 const waiting=busy||view.command?.phase==='queued'||view.command?.phase==='delivered';
 async function command(payload:object){
  setBusy(true);setError('');
  try{
   const response=await sessionFetch('/api/obs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
   const result=await response.json();
   if(!response.ok)throw new Error(result.error||'Befehl nicht angenommen.');
   setView(v=>v?{...v,command:{id:result.id,phase:'queued',outcome:null}}:v);
  }catch(e){setError(e instanceof Error?e.message:'Befehl konnte nicht gesendet werden.');}
  finally{setBusy(false);}
 }
 return <section className="panel" aria-label="OBS Studio">
  <h2>OBS Studio</h2>
  <p>{!view.online?'Ubuntu-Agent offline':state?.connected?'OBS verbunden':'Ubuntu-Agent online, OBS nicht erreichbar'}</p>
  {state?.connected&&<>
   <p>Aktive Szene: <strong>{state.scene}</strong> · {state.recording?'Aufnahme läuft':'Keine Aufnahme'} · {state.streaming?'Live':'Nicht live'}</p>
   <label>Szene <select value={selected} onChange={event=>setSelected(event.target.value)} disabled={waiting}>
    <option value="">Auswählen…</option>
    {state.scenes?.map(scene=><option key={scene} value={scene}>{scene}</option>)}
   </select></label>{' '}
   <button type="button" disabled={waiting||!selected||!state.scenes?.includes(selected)} onClick={()=>void command({type:'scene',scene:selected})}>Szene wechseln</button>{' '}
   <button type="button" disabled={waiting} onClick={()=>void command({type:'record',active:!state.recording})}>{state.recording?'Aufnahme stoppen':'Aufnahme starten'}</button>{' '}
   {state.layoutEnabled&&<fieldset className="obs-layout-options" disabled={waiting||state.recording||state.streaming}>
    <legend>Videomaker-Layout vorbereiten</legend>
    <p>Erstellt oder aktualisiert das ausgewählte Format. Die Szene verwendet einen neutralen Hintergrund, keine Kamera.</p>
    <label>Kanal <input value={layoutBrand} maxLength={32} placeholder="Videomaker" onChange={event=>setLayoutBrand(event.target.value)}/></label>
    <label>Beitragstitel <input value={layoutTitle} maxLength={78} placeholder="Dein Beitrag" onChange={event=>setLayoutTitle(event.target.value)}/></label>
    <label>Namenszeile <input value={layoutByline} maxLength={60} placeholder="Redaktion" onChange={event=>setLayoutByline(event.target.value)}/></label>
    <div><button type="button" onClick={()=>void command({type:'layout',format:'vertical',brand:layoutBrand.trim(),title:layoutTitle.trim(),byline:layoutByline.trim()})}>Hochformat aktivieren</button>{' '}
    <button type="button" onClick={()=>void command({type:'layout',format:'landscape',brand:layoutBrand.trim(),title:layoutTitle.trim(),byline:layoutByline.trim()})}>Querformat aktivieren</button></div>
   </fieldset>}
   {view.allowStream&&<button type="button" disabled={waiting} onClick={()=>{if(window.confirm(state.streaming?'Livestream stoppen?':'Livestream jetzt öffentlich starten?'))void command({type:'stream',active:!state.streaming});}}>{state.streaming?'Stream stoppen':'Stream starten'}</button>}
  </>}
  {view.command&&<p role="status">{labels[view.command.outcome||view.command.phase]||'Status unbekannt'}</p>}
  {error&&<p role="alert">{error}</p>}
 </section>;
}
