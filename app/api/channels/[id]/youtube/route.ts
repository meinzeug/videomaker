import {authorized,sameOrigin,sessionAuthorized,sessionValue} from '@/lib/auth';
import db from '@/lib/db';
import {checkYouTube,clearYouTube,configuredYouTube,readYouTube,hasYouTubeUpload,youtubeUploadEnabled,validStudioId,YouTubeError} from '@/lib/youtube-oauth';
import {NextResponse} from 'next/server';

export const runtime='nodejs';
export const dynamic='force-dynamic';
type Context={params:Promise<{id:string}>};
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{'Cache-Control':'private, no-store'}});
export async function GET(_req:Request,{params}:Context){
 if(!await authorized())return json({code:'expired'},401);
 const {id}=await params;
 if(!validStudioId(id))return json({code:'channel_missing'},404);
 try{const database=db();return json({configured:!!configuredYouTube(),connection:readYouTube(database,id),uploadEnabled:youtubeUploadEnabled(),uploadGranted:hasYouTubeUpload(database,id)});}
 catch{return json({code:'channel_missing'},404);}
}
export async function POST(req:Request,{params}:Context){
 if(!await sameOrigin(req))return json({code:'failed'},403);
 if(!await authorized())return json({code:'expired'},401);
 const config=configuredYouTube(), {id}=await params;
 if(!config)return json({code:'not_configured'},503);
 if(!validStudioId(id))return json({code:'channel_missing'},404);
 const database=db(),session=await sessionValue();
 try{return json({connection:await checkYouTube(database,id,config,()=>sessionAuthorized(database,session))});}
 catch(e){return json({code:e instanceof YouTubeError?e.code:'failed'},409);}
}
export async function DELETE(req:Request,{params}:Context){
 if(!await sameOrigin(req))return json({code:'failed'},403);
 if(!await authorized())return json({code:'expired'},401);
 const {id}=await params;
 if(!validStudioId(id))return json({code:'channel_missing'},404);
 const database=db(),session=await sessionValue();
 return database.transaction(()=>{
  if(!sessionAuthorized(database,session))return json({code:'expired'},401);
  clearYouTube(database,id);
  return json({ok:true});
 }).immediate();
}
