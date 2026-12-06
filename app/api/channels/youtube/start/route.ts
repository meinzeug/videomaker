import {authorized,sameOrigin,sessionAuthorized,sessionValue} from '@/lib/auth';
import db from '@/lib/db';
import {beginYouTube,configuredYouTube,YouTubeError} from '@/lib/youtube-oauth';
import {NextResponse} from 'next/server';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});
export async function POST(req:Request){
 if(!await sameOrigin(req))return json({code:'failed'},403);
 if(!await authorized())return json({code:'expired'},401);
 const config=configuredYouTube();
 if(!config)return json({code:'not_configured'},503);
 const data=await req.json().catch(()=>({})),database=db(),session=await sessionValue();
 try{return json({url:beginYouTube(database,data?.channelId,session,config,Date.now(),()=>sessionAuthorized(database,session),data?.purpose==='upload'?'upload':'read')});}
 catch(e){return json({code:e instanceof YouTubeError?e.code:'failed'},409);}
}
