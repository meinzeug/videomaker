'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, BookOpen, RefreshCw, Wallet } from 'lucide-react';
import type { AgencyOverviewData } from '@/lib/agency-overview';
import { apiResponseJson, sessionFetch } from './session-fetch';

const euro = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const monthName = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const amount = (cents: number) => euro.format(cents / 100);
const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 290px), 1fr))', gap: 16 };

type View = { status: 'loading' } | { status: 'loaded'; data: AgencyOverviewData } | { status: 'error'; message: string };

export default function AgencyOverview({ onOpenFinance, onOpenJournal }: { onOpenFinance: () => void; onOpenJournal: () => void }) {
 const [view, setView] = useState<View>({ status: 'loading' });
 const [revision, setRevision] = useState(0);

 useEffect(() => {
  const request = new AbortController();
  void sessionFetch('/api/agency/overview', { signal: request.signal, cache: 'no-store' }).then(apiResponseJson).then(data => {
   if (!request.signal.aborted) setView({ status: 'loaded', data });
  }).catch((error: unknown) => {
   if (!request.signal.aborted) setView({ status: 'error', message: error instanceof Error && error.name !== 'TypeError' ? error.message : 'Agenturübersicht konnte nicht geladen werden.' });
  });
  return () => request.abort();
 }, [revision]);

 const data = view.status === 'loaded' ? view.data : null;
 const { cash, journal } = data ?? {};

 return <section aria-labelledby="agency-title" style={{ display: 'grid', gap: 18 }}>
  <header className="page-heading" style={{ minHeight: 150 }}>
   <div>
    <p className="eyebrow"><span />BETRIEB</p>
    <h1 id="agency-title">Agentur<span>.</span></h1>
    <p>Einnahmen, Ausgaben, Belege und Buchungsjournal auf einen Blick.</p>
   </div>
  </header>
  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
   <h2>{data ? monthName.format(new Date(`${data.month}-01T00:00:00Z`)) : 'Aktueller Monat'}</h2>
   <button type="button" className="secondary-action" disabled={view.status === 'loading'} onClick={() => { setView({ status: 'loading' }); setRevision(v => v + 1); }}>
    <RefreshCw size={15} aria-hidden="true" /> Übersicht aktualisieren
   </button>
  </div>
  {view.status === 'loading' && <p role="status">Übersicht wird geladen …</p>}
  {view.status === 'error' && <p className="error" role="alert">{view.message}</p>}
  <div style={grid} aria-busy={view.status === 'loading'}>
   <section className="panel" style={{ display: 'grid', gap: 14, alignContent: 'start' }} aria-labelledby="agency-finance">
    <h3 id="agency-finance"><Wallet size={19} aria-hidden="true" /> Finanzen</h3>
    {cash && <>
     <dl style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', margin: 0, gap: 12 }}>
      <div><dt>Einnahmen</dt><dd style={{ margin: 0, fontSize: 21, fontWeight: 700 }}>{amount(cash.incomeCents)}</dd></div>
      <div><dt>Ausgaben</dt><dd style={{ margin: 0, fontSize: 21, fontWeight: 700 }}>{amount(cash.expenseCents)}</dd></div>
     </dl>
     <p>{cash.activeEntries === 0 ? 'Keine aktiven Finanzvorgänge im Monat.' : `${cash.missingReceipts} von ${cash.activeEntries} aktiven Vorgängen ohne hinterlegten Beleg.`}</p>
    </>}
    <p>Nur erfasste, nicht stornierte Vorgänge. Kein Bankkontostand.</p>
    <div><button type="button" className="secondary-action" onClick={onOpenFinance}>Finanzen öffnen <ArrowRight size={16} aria-hidden="true" /></button></div>
   </section>
   <section className="panel" style={{ display: 'grid', gap: 14, alignContent: 'start' }} aria-labelledby="agency-journal">
    <h3 id="agency-journal"><BookOpen size={19} aria-hidden="true" /> Buchungsjournal</h3>
    {journal && <>
     <dl style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', margin: 0, gap: 12 }}>
      <div><dt>Buchungen</dt><dd style={{ margin: 0, fontSize: 21, fontWeight: 700 }}>{journal.entries}</dd></div>
      <div><dt>Stornobuchungen</dt><dd style={{ margin: 0, fontSize: 21, fontWeight: 700 }}>{journal.reversals}</dd></div>
     </dl>
     {journal.entries === 0 && journal.reversals === 0 && <p>Keine Buchungen im Monat.</p>}
    </>}
    <p>Das Journal ist getrennt von den Finanzvorgängen. Die Zahlen werden nicht zusammengezählt.</p>
    <div><button type="button" className="secondary-action" onClick={onOpenJournal}>Buchungsjournal öffnen <ArrowRight size={16} aria-hidden="true" /></button></div>
   </section>
  </div>
 </section>;
}
