import {NextResponse} from 'next/server';
import {createHash,timingSafeEqual} from 'node:crypto';
import db from '@/lib/db';
import {ensureObsSchema,obsEnabled,obsEnqueue,obsStreamEnabled,parseObsCommand,readObsJson} from '@/lib/obs-control';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{'Cache-Control':'private, no-store'}});
const hash=(v:string)=>createHash('sha256').update(v).digest();
export async function POST(request:Request) {
 const key=process.env.OBS_AUTOMATION_TOKEN||'', incoming=request.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43,128})$/)?.[1];
 if(!obsEnabled()||!/^[A-Za-z0-9_-]{43,128}$/.test(key)||key===process.env.OBS_AGENT_TOKEN||!incoming||!timingSafeEqual(hash(key),hash(incoming)))return json({error:'Nicht erlaubt.'},401);
 const command=parseObsCommand(await readObsJson(request,4096),obsStreamEnabled());
 if(!command)return json({error:'Ungültiger OBS-Befehl.'},400);
 const database=db();ensureObsSchema(database);
 const result=obsEnqueue(database,command,()=>true);
 return json(result,result.status);
}
