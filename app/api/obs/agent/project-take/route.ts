import {NextResponse} from 'next/server';
import db from '@/lib/db';
import {obsAgentAuthorized,readObsJson} from '@/lib/obs-control';
import {beatObsProjectRecorder,ensureObsTakeControlSchema,obsProjectCaptureEnabled,parseObsTakeBeat} from '@/lib/obs-take-control';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{'Cache-Control':'private, no-store'}});

export async function POST(req:Request){
 if(!obsAgentAuthorized(req.headers.get('authorization')))return json({error:'Nicht erlaubt.'},401);
 if(!obsProjectCaptureEnabled())return json({error:'Projektaufnahme deaktiviert.'},404);
 const beat=parseObsTakeBeat(await readObsJson(req,4096));
 if(!beat)return json({error:'Ungültiger Recorder-Status.'},400);
 const database=db();ensureObsTakeControlSchema(database);
 return json(beatObsProjectRecorder(database,beat));
}
