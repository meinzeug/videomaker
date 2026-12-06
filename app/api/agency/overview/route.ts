import { NextResponse } from 'next/server';
import { readAgencyOverview } from '@/lib/agency-overview';
import { authorized } from '@/lib/auth';
import db from '@/lib/db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'private, no-store' };

export async function GET() {
 try {
  if (!await authorized()) {
   return NextResponse.json({ error: 'Nicht angemeldet.' }, { status: 401, headers });
  }
  return NextResponse.json(readAgencyOverview(db(), new Date()), { headers });
 } catch {
  console.error('Agenturübersicht konnte nicht geladen werden.');
  return NextResponse.json({ error: 'Agenturübersicht konnte nicht geladen werden.' }, { status: 500, headers });
 }
}
