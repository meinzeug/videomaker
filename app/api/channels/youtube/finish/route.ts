import {authorized,sameOrigin,sessionAuthorized,sessionValue} from '@/lib/auth';
import db from '@/lib/db';
import {configuredYouTube,connectYouTube,consumeYouTube,YouTubeError} from '@/lib/youtube-oauth';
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
 const authed=()=>sessionAuthorized(database,session);
 let id:string|undefined;
 try{
  const pending=consumeYouTube(database,data?.state,session,Date.now(),authed);
  id=pending.id;
  if(data?.result==='cancelled')return json({channelId:id,code:'cancelled'});
  const connection=await connectYouTube(database,pending,data?.code,config,authed);
  return json({channelId:id,connection,code:'connected'});
 }catch(e){return json({channelId:id,code:e instanceof YouTubeError?e.code:'failed'},409);}
}
