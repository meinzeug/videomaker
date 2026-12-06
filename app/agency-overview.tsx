'use client';

import {useEffect,useState} from 'react';
import {ArrowRight,BookOpen,CalendarDays,CheckCircle2,ListChecks,Receipt,RefreshCw,Send,Wallet, type LucideIcon} from 'lucide-react';
import type {AgencyOverviewData} from '@/lib/agency-overview';
import {apiResponseJson,sessionFetch} from './session-fetch';
import styles from './agency-workspace.module.css';

const euro=new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'});
const dayName=new Intl.DateTimeFormat('de-DE',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'});
const monthName=new Intl.DateTimeFormat('de-DE',{month:'long',year:'numeric',timeZone:'UTC'});
const money=(cents:number)=>euro.format(cents/100);
type View='today'|'month'|'guide';
type Props={onOpenFinance:(view?:'all'|'missing')=>void;onOpenJournal:()=>void;onOpenSocial:()=>void};
type Action={id:string;Icon:LucideIcon;title:string;description:string;button:string;run:()=>void;badge?:string};
const views=[['today','Was steht an?'],['month','Monatsübersicht'],['guide','So arbeitest du']] as const;

export default function AgencyOverview({onOpenFinance,onOpenJournal,onOpenSocial}:Props){
 const [view,setView]=useState<View>('today');
 const [data,setData]=useState<AgencyOverviewData|null>(null);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
  const request=new AbortController();
  void sessionFetch('/api/agency/overview',{signal:request.signal,cache:'no-store'}).then(apiResponseJson).then(value=>{
   if(!request.signal.aborted){setData(value);setLoading(false);}
  }).catch((failure:unknown)=>{
   if(!request.signal.aborted){setError(failure instanceof Error&&failure.name!=='TypeError'?failure.message:'Agenturübersicht konnte nicht geladen werden.');setLoading(false);}
  });
  return()=>request.abort();
 },[revision]);
 const actions:Action[]=[];
 if(data){
  const {cash,social}=data;
  if(social.due>0)actions.push({id:'due',Icon:CalendarDays,title:social.due===1?'Ein Beitrag steht zur Übergabe an':social.due+' Beiträge stehen zur Übergabe an',description:'Der interne Planungstag ist erreicht. Prüfe Text und MP4, bevor du manuell im richtigen Konto veröffentlichst.',button:'Zur Social-Planung',run:onOpenSocial,badge:'Heute oder früher'});
  if(cash.missingReceipts>0)actions.push({id:'receipts',Icon:Receipt,title:cash.missingReceipts===1?'Bei einem Vorgang fehlt der Beleg':cash.missingReceipts+' Vorgänge ohne Beleg',description:'Öffne die Finanzen mit dem Belegfilter. Ergänze vorhandene Nachweise beim jeweiligen Vorgang.',button:'Belege ergänzen',run:()=>onOpenFinance('missing'),badge:'Dieser Monat'});
  if(social.needsReview>0)actions.push({id:'social-review',Icon:ListChecks,title:social.needsReview===1?'Einen vorbereiteten Beitrag prüfen':social.needsReview+' vorbereitete Beiträge prüfen',description:'Kanal, MP4 oder Beschreibung sind nicht mehr vollständig. Korrigiere die Zuordnung vor der Übergabe.',button:'Beiträge prüfen',run:onOpenSocial});
  if(social.drafts>0)actions.push({id:'drafts',Icon:Send,title:social.drafts===1?'Einen Social-Entwurf fertigstellen':social.drafts+' Social-Entwürfe weiterbearbeiten',description:'Wähle die fertige MP4 zum Skript aus und ergänze den Text für den Zielkanal.',button:'Entwürfe öffnen',run:onOpenSocial});
  if(!cash.activeEntries)actions.push({id:'start-finance',Icon:Wallet,title:'Erste Einnahme oder Ausgabe erfassen',description:'Halte einen tatsächlichen Vorgang fest, sobald es einen gibt. Keine Zahlung wird ausgelöst.',button:'Finanzen öffnen',run:()=>onOpenFinance()});
 }
 const guide:Action[]=[
  {id:'guide-finance',Icon:Receipt,title:'1. Vorgang und Beleg zusammenhalten',description:'Trage Einnahmen und Ausgaben mit Datum und Betrag ein und hänge den passenden Beleg an.',button:'Finanzen öffnen',run:()=>onOpenFinance()},
  {id:'guide-social',Icon:Send,title:'2. Beiträge pro Kanal vorbereiten',description:'Wähle Skript, Video und Kanal. Lege den internen Termin fest und veröffentliche das fertige Paket im passenden Konto.',button:'Social öffnen',run:onOpenSocial},
  {id:'guide-month',Icon:BookOpen,title:'3. Den Monat durchsehen',description:'Prüfe Beleglücken und die getrennten Einträge im Journal. Die Übersicht nimmt keine Buchung oder Freigabe vor.',button:'Buchungsjournal öffnen',run:onOpenJournal},
 ];
 const todayLabel=data?dayName.format(new Date(data.today+'T12:00:00Z')):'';
 const monthLabel=data?monthName.format(new Date(data.month+'-01T12:00:00Z')):'';
 function renderAction(action:Action){const Icon=action.Icon;return <li key={action.id}><div className={styles.actionIcon}><Icon size={18} aria-hidden="true"/></div><div><h3>{action.title}</h3><p>{action.description}</p>{action.badge&&<p><span className={styles.chip}>{action.badge}</span></p>}</div><button type="button" className="secondary-action" onClick={action.run}>{action.button}<ArrowRight size={15} aria-hidden="true"/></button></li>;}
 return <section className={styles.workspace} aria-labelledby="agency-title">
  <header className={styles.hero}><div><p className={styles.eyebrow}><ListChecks size={15} aria-hidden="true"/> CREATOR STUDIO / BETRIEB</p><h1 id="agency-title">Deine Agentur<span>.</span></h1><p>Sieh, was als Nächstes dran ist. Spring direkt zu Belegen, Buchungen oder Beiträgen, statt dich durch Formulare zu suchen.</p></div><button type="button" className="secondary-action" disabled={loading} onClick={()=>{setLoading(true);setError('');setRevision(n=>n+1);}}><RefreshCw size={15} aria-hidden="true"/> Aktualisieren</button></header>
  <nav className={styles.tabs} aria-label="Agenturbereich">{views.map(([key,label])=><button type="button" key={key} aria-pressed={view===key} onClick={()=>setView(key)}>{label}</button>)}</nav>
  {loading&&<p role="status">{data?'Stand wird aktualisiert …':'Agenturübersicht wird geladen …'}</p>}
  {error&&<p className="alert" role="alert">{error}{data?' Es wird der letzte geladene Stand angezeigt.':''}</p>}
  {view==='today'&&<div className={styles.stack}>
   <section className={styles.panel} aria-labelledby="agency-today">
    <div className={styles.head}><div><h2 id="agency-today">Deine nächsten Schritte</h2><p>Vorschläge aus deinen erfassten Vorgängen und deiner Social-Planung.</p></div>{data&&<span className={styles.chip}><CalendarDays size={14} aria-hidden="true"/> {todayLabel}</span>}</div>
    {!!actions.length&&<ul className={styles.actions}>{actions.map(renderAction)}</ul>}
    {data&&!actions.length&&<p className={styles.success}><CheckCircle2 size={19} aria-hidden="true"/> Aus deinen erfassten Daten ergibt sich gerade kein offener Schritt.</p>}
   </section>
   <div className={styles.guideGrid}>
    <section className={styles.panel}><div className={styles.inline}><Wallet size={19} aria-hidden="true"/><h3>Finanzen</h3></div><p>Belege und tatsächliche Einnahmen oder Ausgaben.</p><div><button type="button" className="secondary-action" onClick={()=>onOpenFinance()}>Finanzen öffnen <ArrowRight size={15} aria-hidden="true"/></button></div></section>
    <section className={styles.panel}><div className={styles.inline}><BookOpen size={19} aria-hidden="true"/><h3>Buchungsjournal</h3></div><p>Konten, Buchungen und Stornos getrennt prüfen.</p><div><button type="button" className="secondary-action" onClick={onOpenJournal}>Buchungsjournal öffnen <ArrowRight size={15} aria-hidden="true"/></button></div></section>
    <section className={styles.panel}><div className={styles.inline}><Send size={19} aria-hidden="true"/><h3>Social</h3></div><p>{data?data.social.ready+' bereit zur manuellen Übergabe.':'Beiträge je Kanal planen und vorbereiten.'}</p><div><button type="button" className="secondary-action" onClick={onOpenSocial}>Social öffnen <ArrowRight size={15} aria-hidden="true"/></button></div></section>
   </div>
  </div>}
  {view==='month'&&<div className={styles.stack}>
   <div className={styles.head}><div><h2>Monat im Überblick</h2><p>Die Finanzvorgänge und das Buchungsjournal werden getrennt ausgewertet.</p></div>{data&&<span className={styles.chip}><CalendarDays size={14} aria-hidden="true"/> {monthLabel}</span>}</div>
   {data&&<div className={styles.monthGrid}>
    <section className={styles.panel}><div className={styles.inline}><Wallet size={19} aria-hidden="true"/><h3>Finanzvorgänge</h3></div>
     <dl className={styles.metrics}><div><dt>Einnahmen</dt><dd>{money(data.cash.incomeCents)}</dd></div><div><dt>Ausgaben</dt><dd>{money(data.cash.expenseCents)}</dd></div><div><dt>Ohne Beleg</dt><dd>{data.cash.missingReceipts}</dd></div></dl>
     <p className={styles.explain}>Nur erfasste, nicht stornierte Vorgänge im Monat. Kein Bankkontostand.</p>
     <div><button type="button" className="secondary-action" onClick={()=>onOpenFinance()}>Finanzen öffnen <ArrowRight size={15} aria-hidden="true"/></button></div>
    </section>
    <section className={styles.panel}><div className={styles.inline}><BookOpen size={19} aria-hidden="true"/><h3>Buchungsjournal</h3></div>
     <dl className={styles.metrics}><div><dt>Buchungen</dt><dd>{data.journal.entries}</dd></div><div><dt>Stornobuchungen</dt><dd>{data.journal.reversals}</dd></div></dl>
     <p className={styles.explain}>Diese Zahlen werden nicht mit den Finanzvorgängen verrechnet.</p>
     <div><button type="button" className="secondary-action" onClick={onOpenJournal}>Buchungsjournal öffnen <ArrowRight size={15} aria-hidden="true"/></button></div>
    </section>
   </div>}
  </div>}
  {view==='guide'&&<section className={styles.panel} aria-labelledby="agency-guide"><div className={styles.head}><div><h2 id="agency-guide">Dein Ablauf</h2><p>Vom ersten Beleg bis zum Monatscheck. Du entscheidest, welche Schritte für dich gerade passen.</p></div></div><ol className={styles.actions}>{guide.map(renderAction)}</ol></section>}
 </section>;
}
