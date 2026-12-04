import { NextResponse } from 'next/server';
import { authorized, sameOrigin, sessionAuthorized, sessionValue } from '@/lib/auth';
import db from '@/lib/db';
import { ensureObsSchema, obsEnabled, obsEnqueue, obsStreamEnabled, obsView, parseObsCommand, readObsJson } from '@/lib/obs-control';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{'Cache-Control':'private, no-store'}});

export async function GET() {
 if(!await authorized()) return json({error:'Nicht angemeldet.'},401);
 if(!obsEnabled()) return json({enabled:false});
 const database=db(); ensureObsSchema(database);
 return json({enabled:true,allowStream:obsStreamEnabled(),...obsView(database)});
}
export async function POST(request:Request) {
 if(!await authorized()||!await sameOrigin(request)) return json({error:'Nicht erlaubt.'},403);
 if(!obsEnabled()) return json({error:'OBS-Steuerung ist deaktiviert.'},404);
 const command=parseObsCommand(await readObsJson(request,4096),obsStreamEnabled());
 if(!command) return json({error:'Ungültiger OBS-Befehl.'},400);
 const session=await sessionValue(), database=db(); ensureObsSchema(database);
 const result=obsEnqueue(database,command,()=>sessionAuthorized(database,session));
 return json(result,result.status);
}
