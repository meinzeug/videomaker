'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Archive, CalendarDays, Clipboard, Download, Plus, Send, Video} from 'lucide-react';
import {isSocialPlatform,SOCIAL_PLATFORMS,type SocialDraftInput,type SocialEntry,type SocialPlatform} from '@/lib/social-posts';
import {apiResponseJson,sessionFetch} from './session-fetch';

type Project={id:string;title:string};
type Channel={id:string;name:string;platform:string;handle:string};
type Recording={id:string;created_at:string;mime:string;size:number;source?:string};
type Options={projectId:string;channelIds:string[];recordings:Recording[]};
const calendar=new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeZone:'UTC'});
const mediaDate=new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Berlin'});
const fetchJson=async(path:string,options:RequestInit={})=>apiResponseJson(await sessionFetch(path,{cache:'no-store',...options}));
const saveJson=(body:unknown)=>fetchJson('/api/social',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
const blank=(projectId=''):SocialDraftInput=>({id:crypto.randomUUID(),version:0,projectId,channelId:'',recordingId:null,title:'',caption:'',plannedDay:'',state:'draft'});
const label=(s:SocialEntry['state'])=>({draft:'Entwurf',ready:'Bereit zur manuellen Übergabe',archived:'Archiviert'})[s];

export default function SocialStudio({projects,channels,initialProjectId,onOpenChannels,onOpenProject}:{projects:Project[];channels:Channel[];initialProjectId?:string;onOpenChannels:()=>void;onOpenProject:(id:string)=>void}){
 const [entries,setEntries]=useState<SocialEntry[]>([]),[loading,setLoading]=useState(true),[truncated,setTruncated]=useState(false);
 const [archive,setArchive]=useState(false),[platform,setPlatform]=useState<SocialPlatform|''>(''),[revision,setRevision]=useState(0);
 const [draft,setDraft]=useState<SocialDraftInput|null>(null),[options,setOptions]=useState<Options|null>(null),[optionError,setOptionError]=useState('');
 const [saving,setSaving]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [insecureCopy,setInsecureCopy]=useState<{id:string;caption:string}|null>(null);
 const formRef=useRef<HTMLFormElement>(null),busy=useRef(false);
 const projectId=draft?.projectId??'';
 useEffect(()=>{const ctrl=new AbortController();fetchJson('/api/social'+(archive?'?archive=1':''),{signal:ctrl.signal}).then(d=>{if(!ctrl.signal.aborted){setEntries(d.entries);setTruncated(d.truncated);setLoading(false);}}).catch(e=>{if(!ctrl.signal.aborted){setError(e.message);setLoading(false);}});return()=>ctrl.abort();},[archive,revision]);
 useEffect(()=>{if(!projectId)return;const ctrl=new AbortController(),path='/api/projects/'+encodeURIComponent(projectId);
  Promise.all([fetchJson(path+'/channels',{signal:ctrl.signal}),fetchJson(path+'/recordings',{signal:ctrl.signal})]).then(([a,b])=>{if(!ctrl.signal.aborted)setOptions({projectId,channelIds:a.channelIds,recordings:b.recordings.filter((r:Recording)=>r.mime==='video/mp4')});}).catch(e=>{if(!ctrl.signal.aborted)setOptionError(e.message);});
  return()=>ctrl.abort();},[projectId]);
 const relevant=options?.projectId===projectId?options:null;
 const targetChannels=channels.filter(c=>relevant?.channelIds.includes(c.id)&&isSocialPlatform(c.platform));
 const resetMessages=()=>{setNotice('');setError('');};
 const reload=()=>{setLoading(true);setRevision(n=>n+1);};
 const startForm=(value:SocialDraftInput)=>{if(busy.current)return;resetMessages();setOptionError('');if(draft?.projectId!==value.projectId)setOptions(null);setDraft(value);requestAnimationFrame(()=>formRef.current?.scrollIntoView({block:'start',behavior:'smooth'}));};
 const edit=(entry:SocialEntry)=>startForm({id:entry.id,version:entry.version,projectId:entry.projectId,channelId:entry.channelId,recordingId:entry.recordingId,title:entry.title,caption:entry.caption,plannedDay:entry.plannedDay,state:entry.state==='ready'?'ready':'draft'});
 async function save(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!draft||busy.current)return;
  busy.current=true;setSaving(true);resetMessages();try{await saveJson(draft);setNotice(draft.state==='ready'?'Beitrag ist zur manuellen Übergabe bereit.':'Entwurf gespeichert.');setDraft(null);setOptions(null);reload();}catch(e){setError(e instanceof Error?e.message:'Speichern fehlgeschlagen.');}finally{busy.current=false;setSaving(false);}
 }
 async function moveToArchive(entry:SocialEntry){if(busy.current||!confirm('Diesen Beitrag ins Archiv verschieben? Das Video bleibt beim Skript.'))return;
  busy.current=true;setSaving(true);resetMessages();try{await saveJson({id:entry.id,version:entry.version,archive:true});if(draft?.id===entry.id){setDraft(null);setOptions(null);}reload();setNotice('Beitrag archiviert.');}catch(e){setError(e instanceof Error?e.message:'Archivieren fehlgeschlagen.');}finally{busy.current=false;setSaving(false);}
 }
 async function copy(entry:SocialEntry){setInsecureCopy(null);try{await navigator.clipboard.writeText(entry.caption);setNotice('Beschreibung kopiert.');}catch{setInsecureCopy({id:entry.id,caption:entry.caption});}}
 const entriesShown=entries.filter(item=>!platform||item.platform===platform);
 return <section aria-labelledby="social-title" className="social-hub">
  <header className="page-heading"><div><p className="eyebrow"><span/> VERÖFFENTLICHUNG</p><h1 id="social-title">Social-Zentrale<span>.</span></h1><p>Plane Beiträge für TikTok, YouTube, Instagram und Facebook. Entwürfe bleiben mit Skript, Videodatei und Kanal verknüpft.</p></div></header>
  <div className="panel social-limits"><CalendarDays size={20} aria-hidden="true"/><p><strong>Interne Planung, keine automatische Veröffentlichung.</strong> Plattformkonten sind nicht verbunden. Übernimm Text und MP4, wenn du den Beitrag manuell veröffentlichen willst.</p></div>
  <div className="social-tools"><div className="heading-actions"><button type="button" className={archive?'secondary-action':'primary'} aria-pressed={!archive} disabled={saving} onClick={()=>{if(archive){setArchive(false);setLoading(true);}}}><Send size={16}/> Planung</button><button type="button" className={archive?'primary':'secondary-action'} aria-pressed={archive} disabled={saving} onClick={()=>{if(!archive){setArchive(true);setLoading(true);}}}><Archive size={16}/> Archiv</button></div><div className="heading-actions"><label>Plattform <select value={platform} onChange={e=>setPlatform(e.target.value as SocialPlatform|'')}><option value="">Alle</option>{Object.entries(SOCIAL_PLATFORMS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><button type="button" className="secondary-action" onClick={onOpenChannels}>Kanäle verwalten</button><button type="button" className="primary" disabled={!projects.length||saving||!!draft} onClick={()=>{if(archive){setArchive(false);setLoading(true);}setPlatform('');startForm(blank(initialProjectId));}}><Plus size={18}/> Neuer Beitrag</button></div></div>
  {notice&&<p role="status" className="progress">{notice}</p>}{error&&<p role="alert" className="alert">{error}</p>}
  {draft&&<form className="panel social-form" ref={formRef} onSubmit={save} aria-label="Beitrag bearbeiten">
   <h2>{draft.version?'Beitrag bearbeiten':'Neuer Beitrag'}</h2>
   <fieldset disabled={saving}><label>Skript<select required value={draft.projectId} onChange={e=>{setOptions(null);setOptionError('');setDraft({...draft,projectId:e.target.value,channelId:'',recordingId:null});}}><option value="">Skript auswählen</option>{projects.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
   <label>Zielkanal<select required disabled={!relevant} value={draft.channelId} onChange={e=>setDraft({...draft,channelId:e.target.value})}><option value="">Kanal auswählen</option>{targetChannels.map(c=><option value={c.id} key={c.id}>{SOCIAL_PLATFORMS[c.platform as SocialPlatform]} · {c.name}{c.handle?' · '+c.handle:''}</option>)}</select></label>
   <label>Video (MP4)<select disabled={!relevant} value={draft.recordingId??''} onChange={e=>setDraft({...draft,recordingId:e.target.value||null})}><option value="">Noch kein Video</option>{relevant?.recordings.map(r=><option key={r.id} value={r.id}>{mediaDate.format(new Date(r.created_at))} · {r.source==='editor'?'Schnitt-Export · ':''}{(r.size/1048576).toFixed(1)} MB</option>)}</select></label>
   <label>Interner Planungstag<input type="date" min="2000-01-01" max="2099-12-31" value={draft.plannedDay} onChange={e=>setDraft({...draft,plannedDay:e.target.value})}/></label>
   <label className="wide">Titel<input required maxLength={150} value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
   <label className="wide">Beschreibung<textarea maxLength={5000} rows={5} value={draft.caption} onChange={e=>setDraft({...draft,caption:e.target.value})}/></label>
   <label className="wide">Status<select value={draft.state} onChange={e=>setDraft({...draft,state:e.target.value as SocialDraftInput['state']})}><option value="draft">Entwurf</option><option value="ready">Bereit zur manuellen Übergabe</option></select></label></fieldset>
   {optionError&&<p role="alert">{optionError}</p>}
   {relevant&&!targetChannels.length&&<p>Diesem Skript ist noch kein unterstützter Kanal zugewiesen. <button type="button" className="text-button" onClick={()=>{if(confirm('Ungespeicherte Eingaben verwerfen und das Skript öffnen?'))onOpenProject(projectId);}}>Skript öffnen</button></p>}
   <div className="heading-actions"><button type="submit" className="primary" disabled={saving||!targetChannels.some(c=>c.id===draft.channelId)}>{saving?'Speichert …':'Beitrag speichern'}</button><button type="button" className="secondary-action" disabled={saving} onClick={()=>{setDraft(null);setOptions(null);setOptionError('');resetMessages();}}>Abbrechen</button></div>
  </form>}
  {loading?<p role="status">Beiträge werden geladen …</p>:!entriesShown.length?<div className="panel social-empty"><h2>{archive?'Keine archivierten Beiträge':'Keine Beiträge in dieser Ansicht'}</h2><p>{!projects.length?'Lege zuerst ein Skript an.':archive?'Archivierte Entwürfe bleiben hier sichtbar.':'Lege einen Beitrag an oder ändere den Plattformfilter.'}</p></div>:<div className="social-entries">{entriesShown.map(item=><article className="panel social-entry" key={item.id}>
   <p className="social-badges"><span>{SOCIAL_PLATFORMS[item.platform]}</span><span>{label(item.state)}</span>{item.plannedDay&&<time dateTime={item.plannedDay}>{calendar.format(new Date(item.plannedDay+'T00:00:00Z'))}</time>}</p>
   <h2>{item.title}</h2><p className="muted">{item.targetAvailable?(item.projectTitle+' · '+item.channelName+(item.channelHandle?' · '+item.channelHandle:'')):'Skript oder Zielkanal nicht mehr zugeordnet'}</p>
   {item.caption&&<p className="social-caption">{item.caption}</p>}
   {item.recordingId&&!item.mediaAvailable&&<p className="muted">Die zugeordnete MP4 ist nicht mehr verfügbar.</p>}
   <div className="heading-actions">{item.targetAvailable&&item.caption&&<button type="button" className="secondary-action" onClick={()=>copy(item)}><Clipboard size={16}/> Beschreibung kopieren</button>}
    {item.targetAvailable&&item.mediaAvailable&&item.recordingId&&<a className="secondary-action" href={`/api/projects/${encodeURIComponent(item.projectId)}/recordings/${encodeURIComponent(item.recordingId)}?download=1`}><Download size={16}/> MP4 laden</a>}
    {item.state!=='archived'&&<><button type="button" className="secondary-action" disabled={saving} onClick={()=>edit(item)}><Video size={16}/> Bearbeiten</button><button type="button" className="secondary-action" disabled={saving} onClick={()=>moveToArchive(item)}><Archive size={16}/> Archivieren</button></>}</div>
   {insecureCopy?.id===item.id&&<label>Beschreibung zum Kopieren<textarea readOnly rows={3} value={insecureCopy.caption} onFocus={e=>e.target.select()}/></label>}
  </article>)}</div>}
  {truncated&&<p className="muted">Es werden die ersten 200 Beiträge der Ansicht angezeigt.</p>}
 </section>;
}
