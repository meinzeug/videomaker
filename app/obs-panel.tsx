'use client';
import {useEffect,useRef,useState} from 'react';
import {Circle, CircleAlert, LayoutTemplate, Monitor, Radio, RectangleHorizontal, RectangleVertical, Square, Workflow} from 'lucide-react';
import {sessionFetch} from './session-fetch';
import ObsSceneEditor from './obs-scene-editor';
import type {SceneEditorState} from '../deploy/obs-agent/scene-edit-contract.mjs';
import styles from './obs-panel.module.css';

type View={
 enabled:boolean; online?:boolean; allowStream?:boolean;
 state?:{connected:boolean;layoutEnabled?:boolean;streamCollection?:string;sceneEditor?:SceneEditorState;scene?:string;scenes?:string[];recording?:boolean;streaming?:boolean}|null;
 command?:{id:string;phase:string;outcome:string|null}|null;
};
const labels:Record<string,string>={queued:'Wartet auf den Agenten',delivered:'An OBS übergeben',expired:'Vor der Übergabe abgelaufen',uncertain:'Ergebnis unbekannt. OBS-Status prüfen.',applied:'Von OBS bestätigt',rejected:'Von OBS nicht ausgeführt'};

export default function ObsPanel(){
 const [view,setView]=useState<View|null>(null),[busy,setBusy]=useState(false),[selected,setSelected]=useState(''),[error,setError]=useState('');
 const [statusUnavailable,setStatusUnavailable]=useState(false);
 const [layoutBrand,setLayoutBrand]=useState(''),[layoutTitle,setLayoutTitle]=useState(''),[layoutByline,setLayoutByline]=useState('');
 const heading=useRef<HTMLHeadingElement>(null),submitting=useRef(false);
 useEffect(()=>{
  heading.current?.focus();
  let stopped=false; let timer:ReturnType<typeof setTimeout>; let request:AbortController|undefined;
  const tick=async()=>{
   request=new AbortController();
   const controller=request;
   const deadline=setTimeout(()=>controller.abort(),6000);
   try {
    const response=await fetch('/api/obs',{cache:'no-store',signal:controller.signal});
    if(!response.ok)throw Error('Status nicht verfügbar');
    const result:View=await response.json();
    if(!stopped){setView(result);setStatusUnavailable(false);}
   }catch{if(!stopped){setView(null);setStatusUnavailable(true);}}
   finally{clearTimeout(deadline);if(!stopped)timer=setTimeout(tick,2500);}
  };
  void tick();return()=>{stopped=true;request?.abort();clearTimeout(timer);};
 },[]);
 const state=view?.online&&view.state?.connected?view.state:null;
 const waiting=busy||view?.command?.phase==='queued'||view?.command?.phase==='delivered';
 const connection=state?'OBS verbunden':statusUnavailable?'Status nicht verfügbar':!view?'Verbindung wird geprüft':!view.enabled?'OBS nicht eingerichtet':!view.online?'Ubuntu-Agent offline':'OBS nicht erreichbar';
 const connectionHint=statusUnavailable?'Der Status konnte nicht geladen werden. Die Verbindung wird erneut geprüft.':
  !view?'Videomaker fragt den aktuellen OBS-Status ab.':
  !view.enabled?'Auf dem Server ist noch keine OBS-Anbindung eingerichtet.':
  !view.online?'Der Ubuntu-Agent meldet sich derzeit nicht. Die Steuerung erscheint wieder, sobald eine Verbindung besteht.':
  'Der Ubuntu-Agent ist online, kann OBS Studio aber nicht erreichen.';
 const commandState=view?.command?.outcome||view?.command?.phase;
 const streamAllowed=!!view?.allowStream&&!!state?.streamCollection;
 const layoutLocked=waiting||!!state?.recording||!!state?.streaming;
 async function command(payload:object){
  if(submitting.current||waiting||!state)return;
  submitting.current=true;setBusy(true);setError('');
  try{
   const response=await sessionFetch('/api/obs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
   const result=await response.json();
   if(!response.ok)throw new Error(result.error||'Befehl nicht angenommen.');
   setView(v=>v?{...v,command:{id:result.id,phase:'queued',outcome:null}}:v);
  }catch(e){setError(e instanceof Error?e.message:'Befehl konnte nicht gesendet werden.');}
  finally{submitting.current=false;setBusy(false);}
 }
 function prepareLayout(format:'vertical'|'landscape'){
  void command({type:'layout',format,brand:layoutBrand.trim(),title:layoutTitle.trim(),byline:layoutByline.trim()});
 }
 function toggleStream(){
  if(!state||!streamAllowed)return;
  if(state.streaming){if(window.confirm('Laufenden OBS-Livestream stoppen?'))void command({type:'stream',active:false});return;}
  if(state.scene&&window.confirm('Jetzt mit „'+state.scene+'“ aus „'+state.streamCollection+'“ an das in OBS konfigurierte Ziel senden? Kamera und Ton können live sein.')){
   void command({type:'stream',active:true,confirmLive:true,scene:state.scene,collection:state.streamCollection});
  }
 }
 return <section className={styles.page} aria-label="OBS Studio">
  <header className={styles.hero}>
   <div className={styles.heroTop}>
    <div>
     <p className="eyebrow">PRODUKTION / REGIE</p>
     <h1 ref={heading} tabIndex={-1}>OBS Studio<span>.</span></h1>
     <p className={styles.intro}>Szenen, Aufnahmen und Livestreams aus dem Videomaker steuern.</p>
    </div>
    <p className={styles.connection} data-connected={!!state} role="status"><span aria-hidden="true"/>{connection}</p>
   </div>
   {state?<dl className={styles.metrics}>
    <div><dt><Monitor size={15} aria-hidden="true"/> Aktive Szene</dt><dd>{state.scene||'Unbekannt'}</dd></div>
    <div><dt><Circle size={15} aria-hidden="true"/> Aufnahme</dt><dd data-live={!!state.recording}>{state.recording?'Läuft':'Bereit'}</dd></div>
    <div><dt><Radio size={15} aria-hidden="true"/> Livestream</dt><dd data-live={!!state.streaming}>{state.streaming?'Live':'Nicht live'}</dd></div>
   </dl>:<p className={styles.offline}><CircleAlert size={18} aria-hidden="true"/>{connectionHint}</p>}
  </header>
  {commandState&&<p className={styles.feedback} role="status" data-outcome={commandState}><strong>Letzter Befehl:</strong> {labels[commandState]||'Status unbekannt'}</p>}
  {error&&<p className={styles.feedback} role="alert" data-outcome="rejected">{error}</p>}
  {state&&<>
   <section aria-labelledby="obs-controls-title" className={styles.section}>
    <h2 id="obs-controls-title">Steuerung</h2>
    <div className={styles.console}>
     <div className={styles.card}>
      <div className={styles.cardIcon}><Monitor size={19} aria-hidden="true"/></div>
      <h3>Szenenwechsel</h3>
      <label className={styles.field} htmlFor="obs-program-scene">Szene für die Ausgabe</label>
      <select className={styles.input} id="obs-program-scene" value={state.scenes?.includes(selected)?selected:''} onChange={event=>setSelected(event.target.value)} disabled={waiting}>
       <option value="">Auswählen…</option>
       {state.scenes?.map(scene=><option key={scene} value={scene}>{scene}</option>)}
      </select>
      <button className={styles.action} type="button" disabled={waiting||!selected||!state.scenes?.includes(selected)} onClick={()=>void command({type:'scene',scene:selected})}>Szene wechseln</button>
     </div>
     <div className={styles.card}>
      <div className={styles.cardIcon}><Circle size={19} aria-hidden="true"/></div>
      <h3>Lokale Aufnahme</h3>
      <p>OBS speichert die Aufnahme auf dem Studio-Rechner.</p>
      <button className={styles.action} type="button" disabled={waiting} onClick={()=>void command({type:'record',active:!state.recording})}>{state.recording?<Square size={15} aria-hidden="true"/>:<Circle size={15} aria-hidden="true"/>}{state.recording?'Aufnahme stoppen':'Aufnahme starten'}</button>
     </div>
     <div className={styles.card}>
      <div className={styles.cardIcon}><Radio size={19} aria-hidden="true"/></div>
      <h3>Livestream</h3>
      <p>{streamAllowed?'Sendet an das in OBS konfigurierte Ziel. Vor dem Start werden Szene und Sammlung angezeigt.':'Livestream-Steuerung ist nicht freigegeben.'}</p>
      {streamAllowed&&<button className={styles.action} data-live-action="true" type="button" disabled={waiting||(!state.streaming&&!state.scene)} onClick={toggleStream}>
       {state.streaming?<Square size={15} aria-hidden="true"/>:<Radio size={15} aria-hidden="true"/>}{state.streaming?'Livestream stoppen':'Livestream starten'}
      </button>}
     </div>
    </div>
   </section>
   {(state.layoutEnabled||state.sceneEditor)&&<section aria-labelledby="obs-layout-title" className={styles.section}>
    <h2 id="obs-layout-title">Layouts und Overlays</h2>
    {layoutLocked&&(state.recording||state.streaming)&&<p className={styles.note}>Layout- und Overlay-Änderungen sind während Aufnahmen oder Livestreams gesperrt.</p>}
    {state.layoutEnabled&&<fieldset className={styles.formCard} disabled={layoutLocked}>
     <legend><LayoutTemplate size={17} aria-hidden="true"/> Videomaker-Layout vorbereiten</legend>
     <p>Erstellt oder aktualisiert das Format mit neutralem Hintergrund. Eine Kamera wird dabei nicht aktiviert.</p>
     <div className={styles.fields}>
      <label className={styles.field}>Kanal <input className={styles.input} value={layoutBrand} maxLength={32} placeholder="Videomaker" onChange={event=>setLayoutBrand(event.target.value)}/></label>
      <label className={styles.field}>Beitragstitel <input className={styles.input} value={layoutTitle} maxLength={78} placeholder="Dein Beitrag" onChange={event=>setLayoutTitle(event.target.value)}/></label>
      <label className={styles.field}>Namenszeile <input className={styles.input} value={layoutByline} maxLength={60} placeholder="Redaktion" onChange={event=>setLayoutByline(event.target.value)}/></label>
     </div>
     <div className={styles.formActions}>
      <button className={styles.action} type="button" onClick={()=>prepareLayout('vertical')}><RectangleVertical size={17} aria-hidden="true"/>Hochformat aktivieren</button>
      <button className={styles.action} type="button" onClick={()=>prepareLayout('landscape')}><RectangleHorizontal size={17} aria-hidden="true"/>Querformat aktivieren</button>
     </div>
    </fieldset>}
    {state.sceneEditor?<ObsSceneEditor key={state.sceneEditor.collection} editor={state.sceneEditor} disabled={layoutLocked} command={command}/>:<p className={styles.note}><Workflow size={16} aria-hidden="true"/> Eigene Szenen und Text-Overlays sind verfügbar, wenn ein verwaltetes Format aktiv und der Szeneneditor auf dem Agenten freigegeben ist.</p>}
   </section>}
  </>}
 </section>;
}
