import {NextResponse} from 'next/server';
import {authorized,sameOrigin,sessionAuthorized,sessionValue} from '@/lib/auth';
import db from '@/lib/db';
import {readObsJson} from '@/lib/obs-control';
import {ensureObsTakeControlSchema,obsProjectCaptureEnabled,parseObsTakeUserCommand,startObsProjectTake,stopObsProjectTake,viewObsProjectTake} from '@/lib/obs-take-control';
export const runtime='nodejs';
export const dynamic='force-dynamic';
type Context={params:Promise<{id:string}>};
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{'Cache-Control':'private, no-store'}});

export async function GET(_req:Request,{params}:Context){
 if(!await authorized())return json({error:'Nicht angemeldet.'},401);
 if(!obsProjectCaptureEnabled())return json({enabled:false});
 const {id}=await params,database=db();
 if(!database.prepare('SELECT 1 FROM projects WHERE id=?').get(id))return json({error:'Skript nicht gefunden.'},404);
 ensureObsTakeControlSchema(database);
 return json({enabled:true,...viewObsProjectTake(database,id)});
}

export async function POST(req:Request,{params}:Context){
 if(!await authorized()||!await sameOrigin(req))return json({error:'Nicht erlaubt.'},403);
 if(!obsProjectCaptureEnabled())return json({error:'OBS-Projektaufnahme ist nicht freigegeben.'},404);
 const cmd=parseObsTakeUserCommand(await readObsJson(req,1024));
 if(!cmd)return json({error:'Ungültiger OBS-Aufnahmebefehl.'},400);
 const {id}=await params,database=db(),session=await sessionValue();
 ensureObsTakeControlSchema(database);
 const approved=()=>obsProjectCaptureEnabled()&&sessionAuthorized(database,session);
 if(cmd.type==='start'){
  const take=startObsProjectTake(database,id,approved);
  return take?json({id:take.id,phase:'reserved'},202):json({error:'Kein bereiter Recorder oder noch eine OBS-Aufnahme offen.'},409);
 }
 const phase=stopObsProjectTake(database,{id:cmd.id,projectId:id},approved);
 return phase?json({id:cmd.id,phase},202):json({error:'Stopp nicht möglich: Aufnahme nicht bestätigt oder Recorder offline.'},409);
}
