import type Database from 'better-sqlite3';

export type AgencyOverviewData = {
 month: string;
 today: string;
 cash: { incomeCents: number; expenseCents: number; activeEntries: number; missingReceipts: number };
 journal: { entries: number; reversals: number };
 social: { drafts: number; ready: number; due: number; needsReview: number };
};

export function readAgencyOverview(database: Database.Database, now: Date): AgencyOverviewData {
 const today = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
 }).format(now);
 const month = today.slice(0,7);
 const [year, monthNum] = month.split('-').map(Number);
 const nextMonth = new Date(Date.UTC(year, monthNum, 1)).toISOString().slice(0, 7);
 const bounds = [`${month}-01`, `${nextMonth}-01`];

 return database.transaction(() => {
  // Existing finance screens own schema initialization, including on an empty installation.
  const table = database.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?");
  let cash = { incomeCents: 0, expenseCents: 0, activeEntries: 0, missingReceipts: 0 };
  if (table.get('finance_entries')) {
   const missing = table.get('finance_documents')
    ? 'NOT EXISTS (SELECT 1 FROM finance_documents d WHERE d.entry_id=e.id)'
    : '1';
   cash = database.prepare(`
    SELECT
     coalesce(sum(CASE WHEN e.direction='income' THEN e.amount_cents ELSE 0 END),0) AS incomeCents,
     coalesce(sum(CASE WHEN e.direction='expense' THEN e.amount_cents ELSE 0 END),0) AS expenseCents,
     count(*) AS activeEntries,
     coalesce(sum(${missing}),0) AS missingReceipts
    FROM finance_entries e
    WHERE e.occurred_on>=? AND e.occurred_on<? AND e.kind='entry'
      AND NOT EXISTS (SELECT 1 FROM finance_entries r WHERE r.reversed_entry_id=e.id)
   `).get(...bounds) as typeof cash;
  }

  let journal = { entries: 0, reversals: 0 };
  if (table.get('ug_ledger_journals')) {
   journal = database.prepare(`
    SELECT count(CASE WHEN kind='entry' THEN 1 END) AS entries,
           count(CASE WHEN kind='reversal' THEN 1 END) AS reversals
    FROM ug_ledger_journals WHERE occurred_on>=? AND occurred_on<?
   `).get(...bounds) as typeof journal;
  }
  let social = { drafts: 0, ready: 0, due: 0, needsReview: 0 };
  if (['social_posts','projects','project_channels','channels','project_recordings'].every(t=>table.get(t))) {
   social = database.prepare(`
    SELECT
     coalesce(sum(CASE WHEN state='draft' THEN 1 ELSE 0 END), 0) AS drafts,
     coalesce(sum(CASE WHEN state='ready' AND eligible=1 THEN 1 ELSE 0 END), 0) AS ready,
     coalesce(sum(CASE WHEN state='ready' AND eligible=1 AND planned_day<>'' AND planned_day<=? THEN 1 ELSE 0 END), 0) AS due,
     coalesce(sum(CASE WHEN state='ready' AND eligible=0 THEN 1 ELSE 0 END), 0) AS needsReview
    FROM (
     SELECT s.state,s.planned_day, CASE WHEN p.id IS NOT NULL AND pc.channel_id IS NOT NULL
       AND c.platform=s.platform AND r.id IS NOT NULL AND trim(s.caption)<>'' THEN 1 ELSE 0 END AS eligible
     FROM social_posts s
     LEFT JOIN projects p ON p.id=s.project_id
     LEFT JOIN project_channels pc ON pc.project_id=s.project_id AND pc.channel_id=s.channel_id
     LEFT JOIN channels c ON c.id=s.channel_id
     LEFT JOIN project_recordings r ON r.id=s.recording_id AND r.project_id=s.project_id AND r.mime='video/mp4'
     WHERE s.state IN ('draft','ready')
    )`).get(today) as typeof social;
  }
  return { month, today, cash, journal, social };
 })();
}
