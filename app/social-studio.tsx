'use client';
import {YouTubeUploadPanel} from './youtube-upload-panel';

import {useEffect,useRef,useState,type FormEvent,type MouseEvent} from 'react';
import {Archive, CalendarDays, ChevronRight, Clipboard, Download, FileText, Info, Plus, Search, Send, Video, X} from 'lucide-react';
import {isSocialPlatform,SOCIAL_PLATFORMS,type SocialDraftInput,type SocialEntry,type SocialPlatform} from '@/lib/social-posts';
import {apiResponseJson,sessionFetch} from './session-fetch';
import styles from './social-workspace.module.css';

type Project={id:string;title:string};
type Channel={id:string;name:string;platform:string;handle:string};
type Recording={id:string;created_at:string;mime:string;size:number;source?:string};
type Options={projectId:string;channelIds:string[];recordings:Recording[]};
type StatusFilter=''|'draft'|'ready';
const calendar=new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeZone:'UTC'});
const mediaDate=new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Berlin'});
const fetchJson=async(path:string,options:RequestInit={})=>apiResponseJson(await sessionFetch(path,{cache:'no-store',...options}));
const saveJson=(body:unknown)=>fetchJson('/api/social',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
const blank=(projectId=''):SocialDraftInput=>({id:crypto.randomUUID(),version:0,projectId,channelId:'',recordingId:null,title:'',caption:'',plannedDay:'',state:'draft'});
const label=(s:SocialEntry['state'])=>({draft:'Entwurf',ready:'Übergabebereit',archived:'Archiviert'})[s];
const date=(day:string)=>calendar.format(new Date(day+'T00:00:00Z'));

function Badge({state}:{state:SocialEntry['state']}){
 return <span className={styles.badge} data-state={state}>{label(state)}</span>;
}

export default function SocialStudio({projects,channels,initialProjectId,onOpenChannels,onOpenProject}:{projects:Project[];channels:Channel[];initialProjectId?:string;onOpenChannels:()=>void;onOpenProject:(id:string)=>void}){
 const [entries,setEntries]=useState<SocialEntry[]>([]),[loading,setLoading]=useState(true),[truncated,setTruncated]=useState(false),[revision,setRevision]=useState(0);
 const [archive,setArchive]=useState(false),[platform,setPlatform]=useState<SocialPlatform|''>(''),[status,setStatus]=useState<StatusFilter>(''),[query,setQuery]=useState('');
 const [detail,setDetail]=useState<SocialEntry|null>(null),[draft,setDraft]=useState<SocialDraftInput|null>(null),[options,setOptions]=useState<Options|null>(null),[optionError,setOptionError]=useState('');
 const [saving,setSaving]=useState(false),[listError,setListError]=useState(''),[panelError,setPanelError]=useState(''),[notice,setNotice]=useState(''),[panelNotice,setPanelNotice]=useState('');
 const [insecureCopy,setInsecureCopy]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null),opener=useRef<HTMLButtonElement|null>(null),viewHeading=useRef<HTMLHeadingElement>(null),dialogHeading=useRef<HTMLHeadingElement>(null),initialDraft=useRef(''),busy=useRef(false);
 const open=!!(draft||detail),projectId=draft?.projectId??'';
 useEffect(()=>{
  const ctrl=new AbortController();
  fetchJson('/api/social'+(archive?'?archive=1':''),{signal:ctrl.signal}).then(d=>{if(!ctrl.signal.aborted){setEntries(d.entries);setTruncated(d.truncated);setLoading(false);}})
   .catch(e=>{if(!ctrl.signal.aborted){setListError(e.message);setLoading(false);}});
  return()=>ctrl.abort();
 },[archive,revision]);
 useEffect(()=>{
  if(!projectId)return;
  const ctrl=new AbortController(),path='/api/projects/'+encodeURIComponent(projectId);
  Promise.all([fetchJson(path+'/channels',{signal:ctrl.signal}),fetchJson(path+'/recordings',{signal:ctrl.signal})])
   .then(([a,b])=>{if(!ctrl.signal.aborted)setOptions({projectId,channelIds:a.channelIds,recordings:b.recordings.filter((r:Recording)=>r.mime==='video/mp4')});})
   .catch(e=>{if(!ctrl.signal.aborted)setOptionError(e.message);});
  return()=>ctrl.abort();
 },[projectId]);
 useEffect(()=>{
  const node=dialog.current;
  if(!node)return;
  if(open&&!node.open){node.showModal();dialogHeading.current?.focus();}
  if(!open&&node.open){node.close();const button=opener.current;if(button?.isConnected&&!button.disabled)button.focus();else viewHeading.current?.focus();}
 },[open]);
 const relevant=options?.projectId===projectId?options:null;
 const targetChannels=channels.filter(c=>relevant?.channelIds.includes(c.id)&&isSocialPlatform(c.platform));
 const readyIncomplete=draft?.state==='ready'&&(!draft.caption.trim()||!relevant?.recordings.some(r=>r.id===draft.recordingId));
 const term=query.trim().toLocaleLowerCase('de');
 const shown=entries.filter(item=>(!platform||item.platform===platform)&&(archive||!status||item.state===status)
  &&(!term||[item.title,item.caption,item.projectTitle,item.channelName,item.channelHandle,SOCIAL_PLATFORMS[item.platform]].some(text=>text?.toLocaleLowerCase('de').includes(term))));
 const filtersActive=!!(term||platform||(!archive&&status));
 const resetFilters=()=>{setPlatform('');setStatus('');setQuery('');};
 const reload=()=>{setLoading(true);setEntries([]);setTruncated(false);setListError('');setRevision(n=>n+1);};
 const clearPanel=()=>{setDetail(null);setDraft(null);setOptions(null);setOptionError('');setPanelError('');setPanelNotice('');setInsecureCopy(false);};
 const closePanel=()=>{if(busy.current)return;if(draft&&initialDraft.current!==JSON.stringify(draft)&&!window.confirm('Ungespeicherte Eingaben verwerfen?'))return;clearPanel();};
 const changeView=(next:boolean)=>{if(archive===next)return;setArchive(next);setStatus('');setNotice('');setLoading(true);setEntries([]);setTruncated(false);setListError('');};
 const startForm=(value:SocialDraftInput)=>{
  if(busy.current)return;
  setPanelError('');setPanelNotice('');setInsecureCopy(false);setOptionError('');
  if(draft?.projectId!==value.projectId)setOptions(null);
  initialDraft.current=JSON.stringify(value);setDraft(value);
  if(detail)requestAnimationFrame(()=>dialogHeading.current?.focus());
 };
 const newEntry=(event:MouseEvent<HTMLButtonElement>)=>{
  opener.current=event.currentTarget;
  if(archive)changeView(false);
  startForm(blank(projects.some(p=>p.id===initialProjectId)?initialProjectId:undefined));
 };
 const openEntry=(entry:SocialEntry,event:MouseEvent<HTMLButtonElement>)=>{
  opener.current=event.currentTarget;setDetail(entry);setPanelNotice('');setPanelError('');setInsecureCopy(false);
 };
 const edit=(entry:SocialEntry)=>startForm({id:entry.id,version:entry.version,projectId:entry.projectId,channelId:entry.channelId,recordingId:entry.recordingId,title:entry.title,caption:entry.caption,plannedDay:entry.plannedDay,state:entry.state==='ready'?'ready':'draft'});
 async function save(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(!draft||busy.current||readyIncomplete||!targetChannels.some(c=>c.id===draft.channelId))return;
  busy.current=true;setSaving(true);setPanelError('');
  try{
   await saveJson(draft);
   setNotice(draft.state==='ready'?'Beitrag ist zur manuellen Übergabe bereit.':'Entwurf gespeichert.');clearPanel();reload();
  }catch(e){setPanelError(e instanceof Error?e.message:'Speichern fehlgeschlagen.');}
  finally{busy.current=false;setSaving(false);}
 }
 async function moveToArchive(entry:SocialEntry){
  if(busy.current||!window.confirm('Diesen Beitrag ins Archiv verschieben? Das Video bleibt beim Skript.'))return;
  busy.current=true;setSaving(true);setPanelError('');
  try{await saveJson({id:entry.id,version:entry.version,archive:true});clearPanel();reload();setNotice('Beitrag archiviert.');}
  catch(e){setPanelError(e instanceof Error?e.message:'Archivieren fehlgeschlagen.');}
  finally{busy.current=false;setSaving(false);}
 }
 async function copy(entry:SocialEntry){
  setInsecureCopy(false);setPanelNotice('');
  try{await navigator.clipboard.writeText(entry.caption);setPanelNotice('Beschreibung kopiert.');}
  catch{setInsecureCopy(true);}
 }

 return <section aria-labelledby="social-title" className={styles.workspace}>
  <header className={styles.hero}>
   <div><p className={styles.eyebrow}>REDAKTION · SOCIAL</p><h1 id="social-title">Social-Zentrale</h1><p>Skripte, Videos und Kanäle an einem Ort. Bereite deine Beiträge für die Veröffentlichung vor.</p></div>
   <div className={styles.actions}><button type="button" className="secondary-action" onClick={onOpenChannels}>Kanäle verwalten</button><button type="button" className="primary" disabled={!projects.length||saving} onClick={newEntry}><Plus size={18} aria-hidden="true"/> Neuer Beitrag</button></div>
  </header>

  <div className={styles.viewBar}>
   <div className={styles.views} role="group" aria-label="Ansicht wechseln">
    <button type="button" aria-pressed={!archive} onClick={()=>changeView(false)}><Send size={17} aria-hidden="true"/> Planung</button>
    <button type="button" aria-pressed={archive} onClick={()=>changeView(true)}><Archive size={17} aria-hidden="true"/> Archiv</button>
   </div>
   <p className={styles.boundary}><Info size={15} aria-hidden="true"/> Manuelle Veröffentlichung · kein automatischer Upload</p>
  </div>

  {!archive&&!loading&&!listError&&<dl className={styles.metrics} aria-label="Beiträge in der geladenen Planung">
   <div><dt><FileText size={16} aria-hidden="true"/> Entwürfe</dt><dd>{entries.filter(item=>item.state==='draft').length}</dd></div>
   <div><dt><Send size={16} aria-hidden="true"/> Übergabebereit</dt><dd>{entries.filter(item=>item.state==='ready').length}</dd></div>
   <div><dt><CalendarDays size={16} aria-hidden="true"/> Mit Planungstag</dt><dd>{entries.filter(item=>!!item.plannedDay).length}</dd></div>
  </dl>}

  {notice&&<p role="status" className={styles.notice}>{notice}</p>}
  {listError&&<div className={styles.error}><p role="alert">{listError}</p><button type="button" className="secondary-action" onClick={reload}>Erneut laden</button></div>}
  <section className={styles.board} aria-labelledby="social-list-title" aria-busy={loading}>
   <header className={styles.boardHeading}>
    <div><p className={styles.eyebrow}>{archive?'ABGESCHLOSSEN':'ARBEITSLISTE'}</p><h2 id="social-list-title" ref={viewHeading} tabIndex={-1}>{archive?'Archivierte Beiträge':'Beitragsplanung'}</h2><p>{archive?'Archivierte Beiträge ansehen und Material wiederfinden.':'Entwürfe prüfen und Beiträge zur manuellen Übergabe vorbereiten.'}</p></div>
    {!loading&&!listError&&<p className={styles.count} role="status">{shown.length} von {entries.length} geladen</p>}
   </header>
   <div className={styles.filters}>
    <label className={styles.search}>Beiträge suchen<span><Search size={16} aria-hidden="true"/><input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Titel, Skript oder Kanal" /></span></label>
    <label>Plattform<select value={platform} onChange={event=>setPlatform(event.target.value as SocialPlatform|'')}><option value="">Alle Plattformen</option>{Object.entries(SOCIAL_PLATFORMS).map(([key,value])=><option key={key} value={key}>{value}</option>)}</select></label>
    {!archive&&<label>Status<select value={status} onChange={event=>setStatus(event.target.value as StatusFilter)}><option value="">Alle Status</option><option value="draft">Entwurf</option><option value="ready">Übergabebereit</option></select></label>}
    {filtersActive&&<button type="button" className="secondary-action" onClick={resetFilters}><X size={15} aria-hidden="true"/> Zurücksetzen</button>}
   </div>
   {loading?<p className={styles.empty} role="status">Beiträge werden geladen …</p>:listError?null:!shown.length?<div className={styles.empty}>
    <h3>{filtersActive?'Keine passenden Beiträge':archive?'Das Archiv ist leer':'Noch keine Beiträge'}</h3>
    <p>{filtersActive?'Ändere die Suche oder die Filter.':archive?'Archivierte Beiträge bleiben hier auffindbar.':!projects.length?'Lege zuerst ein Skript an und ordne ihm einen Kanal zu.':'Lege einen Beitrag an, um ihn einem Skript und Kanal zuzuordnen.'}</p>
   </div>:<>
    <div className={styles.listHead} aria-hidden="true"><span>Beitrag</span><span>Plattform</span><span>Status</span><span>Planungstag</span><span/></div>
    <ul className={styles.list} aria-label={archive?'Archivierte Beiträge':'Geplante Beiträge'}>{shown.map(item=><li key={item.id}>
     <button type="button" className={styles.row} aria-haspopup="dialog" onClick={event=>openEntry(item,event)}>
      <span className={styles.titleCell}><strong>{item.title}</strong><small>{item.targetAvailable?(item.projectTitle||'Skript')+' · '+(item.channelName||'Kanal'):'Skript oder Kanal nicht mehr zugeordnet'}</small></span>
      <span className={styles.platform}>{SOCIAL_PLATFORMS[item.platform]}</span>
      <Badge state={item.state}/>
      <span className={styles.planned}>{item.plannedDay?<time dateTime={item.plannedDay}>{date(item.plannedDay)}</time>:'Ohne Datum'}</span>
      <ChevronRight className={styles.arrow} size={19} aria-hidden="true"/>
     </button>
    </li>)}</ul>
   </>}
   {!loading&&!listError&&truncated&&<p className={styles.limit}>Die Ansicht zeigt bis zu 200 Beiträge. Suche und Filter beziehen sich auf die geladenen Beiträge.</p>}
  </section>

  <dialog className={styles.drawer} aria-labelledby="social-panel-title" ref={dialog} onCancel={event=>{event.preventDefault();closePanel();}}>
   <header className={styles.drawerHeader}><div><p className={styles.eyebrow}>{draft?'REDAKTION':'MANUELLE ÜBERGABE'}</p><h2 id="social-panel-title" ref={dialogHeading} tabIndex={-1}>{draft?(draft.version?'Beitrag bearbeiten':'Neuer Beitrag'):detail?.title}</h2></div>
    <button type="button" className={styles.close} disabled={saving} aria-label="Beitrag schließen" onClick={closePanel}><X size={21} aria-hidden="true"/></button>
   </header>
   {draft?<form className={styles.form} onSubmit={save} aria-label={draft.version?'Beitrag bearbeiten':'Neuer Beitrag'}>
    <fieldset disabled={saving} className={styles.formSection}><legend>01 · Zuordnung</legend>
     <label>Skript<select required value={draft.projectId} onChange={event=>{setOptions(null);setOptionError('');setDraft({...draft,projectId:event.target.value,channelId:'',recordingId:null});}}><option value="">Skript auswählen</option>{projects.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
     <label>Zielkanal<select required disabled={!relevant} value={draft.channelId} onChange={event=>setDraft({...draft,channelId:event.target.value})}><option value="">Kanal auswählen</option>{targetChannels.map(c=><option value={c.id} key={c.id}>{SOCIAL_PLATFORMS[c.platform as SocialPlatform]} · {c.name}{c.handle?' · '+c.handle:''}</option>)}</select></label>
     <label>Video (MP4)<select disabled={!relevant} value={draft.recordingId??''} onChange={event=>setDraft({...draft,recordingId:event.target.value||null})}><option value="">Noch kein Video</option>{relevant?.recordings.map(r=><option key={r.id} value={r.id}>{mediaDate.format(new Date(r.created_at))} · {r.source==='editor'?'Schnitt-Export · ':''}{(r.size/1048576).toFixed(1)} MB</option>)}</select></label>
     {projectId&&!relevant&&!optionError&&<p role="status">Zielkanäle und Videos werden geladen …</p>}
     {optionError&&<p role="alert">{optionError}</p>}
     {relevant&&!targetChannels.length&&<p>Diesem Skript ist noch kein unterstützter Kanal zugewiesen. <button type="button" className="text-button" onClick={()=>{if(window.confirm('Ungespeicherte Eingaben verwerfen und das Skript öffnen?')){clearPanel();onOpenProject(projectId);}}}>Skript öffnen</button></p>}
    </fieldset>
    <fieldset disabled={saving} className={styles.formSection}><legend>02 · Beitrag</legend>
     <label>Titel<input required maxLength={150} value={draft.title} onChange={event=>setDraft({...draft,title:event.target.value})}/></label>
     <label>Beschreibung<textarea maxLength={5000} rows={6} value={draft.caption} onChange={event=>setDraft({...draft,caption:event.target.value})}/></label>
     <label>Interner Planungstag<input type="date" min="2000-01-01" max="2099-12-31" value={draft.plannedDay} onChange={event=>setDraft({...draft,plannedDay:event.target.value})}/></label>
     <label>Status<select value={draft.state} onChange={event=>setDraft({...draft,state:event.target.value as SocialDraftInput['state']})}><option value="draft">Entwurf</option><option value="ready">Bereit zur manuellen Übergabe</option></select></label>
     {readyIncomplete&&<p>Für die Übergabe brauchst du eine verfügbare MP4 und eine Beschreibung.</p>}
    </fieldset>
    {panelError&&<p role="alert" className={styles.panelMessage}>{panelError}</p>}
    <footer className={styles.drawerFooter}><button type="button" className="secondary-action" disabled={saving} onClick={closePanel}>Abbrechen</button><button type="submit" className="primary" disabled={saving||readyIncomplete||!targetChannels.some(c=>c.id===draft.channelId)}>{saving?'Speichert …':'Beitrag speichern'}</button></footer>
   </form>:detail&&<>
    <div className={styles.detail}>
     <div className={styles.meta}><span className={styles.platform}>{SOCIAL_PLATFORMS[detail.platform]}</span><Badge state={detail.state}/></div>
     <dl><div><dt>Skript</dt><dd>{detail.targetAvailable?detail.projectTitle:'Nicht mehr zugeordnet'}</dd></div><div><dt>Zielkanal</dt><dd>{detail.targetAvailable?detail.channelName+(detail.channelHandle?' · '+detail.channelHandle:''):'Nicht mehr zugeordnet'}</dd></div><div><dt>Planungstag</dt><dd>{detail.plannedDay?<time dateTime={detail.plannedDay}>{date(detail.plannedDay)}</time>:'Ohne Datum'}</dd></div></dl>
     <section aria-label="Beschreibung"><h3>Beschreibung</h3><p className={styles.caption}>{detail.caption||'Noch keine Beschreibung hinterlegt.'}</p></section>
     <section aria-label="Veröffentlichungsmaterial"><h3>Material zur manuellen Übergabe</h3><p>{detail.mediaAvailable?'MP4 ist mit dem Skript verknüpft.':detail.recordingId?'Die zugeordnete MP4 ist nicht mehr verfügbar.':'Noch keine MP4 verknüpft.'}</p>
      <div className={styles.actions}>{detail.targetAvailable&&detail.caption&&<button type="button" className="secondary-action" onClick={()=>void copy(detail)}><Clipboard size={16} aria-hidden="true"/> Beschreibung kopieren</button>}
       {detail.targetAvailable&&detail.mediaAvailable&&detail.recordingId&&<a className="secondary-action" href={`/api/projects/${encodeURIComponent(detail.projectId)}/recordings/${encodeURIComponent(detail.recordingId)}?download=1`}><Download size={16} aria-hidden="true"/> MP4 laden</a>}</div>
      {insecureCopy&&<label>Beschreibung zum Kopieren<textarea readOnly rows={4} value={detail.caption} onFocus={event=>event.target.select()}/></label>}
     </section>
     {detail.platform==='youtube'&&detail.state==='ready'&&detail.targetAvailable===1&&detail.mediaAvailable===1&&<YouTubeUploadPanel key={detail.id} id={detail.id} version={detail.version} channel={detail.channelName||'YouTube-Kanal'} />}
     {panelNotice&&<p role="status">{panelNotice}</p>}{panelError&&<p role="alert" className={styles.panelMessage}>{panelError}</p>}
    </div>
    {detail.state!=='archived'&&<footer className={styles.drawerFooter}><button type="button" className="secondary-action" disabled={saving} onClick={()=>void moveToArchive(detail)}><Archive size={16} aria-hidden="true"/> Archivieren</button><button type="button" className="primary" disabled={saving} onClick={()=>edit(detail)}><Video size={16} aria-hidden="true"/> Bearbeiten</button></footer>}
   </>}
  </dialog>
 </section>;
}
