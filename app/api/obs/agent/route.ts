import { NextResponse } from 'next/server';
import db from '@/lib/db';
import { ensureObsSchema, obsAgentAuthorized, obsBeat, obsStreamEnabled, parseObsBeat, readObsJson } from '@/lib/obs-control';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{'Cache-Control':'private, no-store'}});

export async function POST(request:Request) {
 if(!obsAgentAuthorized(request.headers.get('authorization'))) return json({error:'Nicht erlaubt.'},401);
 const beat=parseObsBeat(await readObsJson(request,256_000));
 if(!beat) return json({error:'Ungültiger OBS-Status.'},400);
 const database=db(); ensureObsSchema(database);
 return json({next:obsBeat(database,beat,obsStreamEnabled())});
}
