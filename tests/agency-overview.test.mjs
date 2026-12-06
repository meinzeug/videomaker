import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import Database from 'better-sqlite3';
import { createFinanceEntry, ensureFinanceSchema, reverseFinanceEntry } from '../lib/finance-store.ts';
import { createLedgerAccount, ensureUgLedgerSchema, postLedgerJournal, reverseLedgerJournal } from '../lib/ug-ledger.ts';
import { readAgencyOverview } from '../lib/agency-overview.ts';

registerHooks({resolve(specifier, context, next) {
 if (context.parentURL?.endsWith('/lib/finance-documents.ts') && (specifier === './finance' || specifier === './finance-store')) return next(`${specifier}.ts`, context);
 return next(specifier, context);
}});
const { ensureFinanceDocumentsSchema, storeFinanceDocument } = await import('../lib/finance-documents.ts');

const now = '2026-12-31T23:15:00Z'; // January in Berlin, still December in UTC.
const id = number => `10000000-0000-4000-8000-${String(number).padStart(12, '0')}`;

test('new installation shows zeros without creating any finance tables', () => {
 const db = new Database(':memory:');
 try {
  assert.deepEqual(readAgencyOverview(db, new Date(now)), {
   month: '2027-01', cash: { incomeCents: 0, expenseCents: 0, activeEntries: 0, missingReceipts: 0 },
   journal: { entries: 0, reversals: 0 },
  });
  assert.equal(db.prepare('SELECT count(*) AS count FROM sqlite_schema').get().count, 0);
 } finally { db.close(); }
});

test('month uses Berlin dates; finance reversals, receipts and separate journal are counted correctly', () => {
 const db = new Database(':memory:');
 try {
  ensureFinanceSchema(db);
  const added = (n, occurredOn, direction, amountCents) => createFinanceEntry(db, {
   id: id(n), direction, amountCents, occurredOn, description: 'Probe', counterparty: '', reference: '', channelId: null,
  }, now);
  added(1, '2026-12-31', 'income', 4000);
  added(2, '2027-01-01', 'income', 2500);
  added(3, '2027-01-15', 'expense', 1400);
  added(4, '2027-01-31', 'expense', 800);
  reverseFinanceEntry(db, { id: id(5), entryId: id(3), reason: 'Probe' }, now);
  added(6, '2027-02-01', 'income', 6000);
  assert.equal(readAgencyOverview(db, new Date(now)).cash.missingReceipts, 2);
  ensureFinanceDocumentsSchema(db);
  storeFinanceDocument(db, { id: id(7), entryId: id(4), originalName: 'Test.pdf', data: Buffer.from('Beleg') }, now);
  storeFinanceDocument(db, { id: id(8), entryId: id(4), originalName: 'Test2.pdf', data: Buffer.from('Zweiter Beleg') }, now);
  ensureUgLedgerSchema(db);
  createLedgerAccount(db, { id: id(9), code: '1000', name: 'Kasse', kind: 'asset' }, now);
  createLedgerAccount(db, { id: id(10), code: '4000', name: 'Erlöse', kind: 'income' }, now);
  const lines = [{ accountId: id(9), side: 'debit', amountCents: 60 }, { accountId: id(10), side: 'credit', amountCents: 60 }];
  postLedgerJournal(db, { id: id(11), description: 'Probe Dezember', occurredOn: '2026-12-31', lines }, now);
  postLedgerJournal(db, { id: id(12), description: 'Probe Januar', occurredOn: '2027-01-02', lines }, now);
  reverseLedgerJournal(db, { id: id(13), entryId: id(11), occurredOn: '2027-01-02', reason: 'Probe' }, now);
  const before = db.prepare('SELECT total_changes() AS n').get().n;
  assert.deepEqual(readAgencyOverview(db, new Date(now)), {
   month: '2027-01', cash: { incomeCents: 2500, expenseCents: 800, activeEntries: 2, missingReceipts: 1 },
   journal: { entries: 1, reversals: 1 },
  });
  assert.equal(db.prepare('SELECT total_changes() AS n').get().n, before);
 } finally { db.close(); }
});
