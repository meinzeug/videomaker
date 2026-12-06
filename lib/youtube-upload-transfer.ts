import type {FileHandle} from 'node:fs/promises';
const INIT='https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status';
export const UPLOAD_CHUNK=8*1024*1024;
export const YOUTUBE_VIDEO_ID=/^[A-Za-z0-9_-]{11}$/;
export type Visibility='private'|'unlisted'|'public';
export type UploadInput={title:string;description:string;privacy:Visibility;madeForKids:boolean;syntheticMedia:boolean};
export function youtubeUploadInput(raw:unknown,title:string,description:string):UploadInput{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Ungültige Upload-Freigabe.');
 const v=raw as Record<string,unknown>,privacy=v.privacy;
 if(v.confirm!==true||typeof v.madeForKids!=='boolean'||typeof v.syntheticMedia!=='boolean')throw Error('Bestätige Upload, Zielgruppe und KI-Kennzeichnung ausdrücklich.');
 if(privacy!=='private'&&privacy!=='unlisted'&&privacy!=='public')throw Error('Ungültige Sichtbarkeit.');
 if(!title.trim()||[...title].length>100||Buffer.byteLength(description,'utf8')>5000||/[<>]/.test(title+description))throw Error('YouTube erlaubt maximal 100 Zeichen im Titel und 5.000 Bytes in der Beschreibung, ohne spitze Klammern.');
 return {title,description,privacy,madeForKids:v.madeForKids,syntheticMedia:v.syntheticMedia};
}
export function trustedUploadSession(location:string|null){
 if(!location)throw Error('YouTube hat keine Upload-Sitzung zurückgegeben.');
 const u=new URL(location);
 if(u.protocol!=='https:'||!['www.googleapis.com','youtube.googleapis.com'].includes(u.host)||u.username||u.password||u.hash||u.pathname!=='/upload/youtube/v3/videos'||!u.searchParams.get('upload_id'))throw Error('Ungültige Upload-Sitzung.');
 return u.href;
}
export async function uploadYouTubeFile(file:Pick<FileHandle,'read'>,size:number,meta:UploadInput,bearer:string,allow:()=>boolean,fetcher:typeof fetch=fetch){
 if(!Number.isSafeInteger(size)||size<=0||!allow())throw Error('Upload nicht freigegeben.');
 const headers={Authorization:'Bearer '+bearer};
 const opts={cache:'no-store' as const,redirect:'manual' as const};
 const response=await fetcher(INIT,{...opts,method:'POST',headers:{...headers,'Content-Type':'application/json','X-Upload-Content-Type':'video/mp4','X-Upload-Content-Length':String(size)},body:JSON.stringify({snippet:{title:meta.title,description:meta.description,categoryId:'22'},status:{privacyStatus:meta.privacy,selfDeclaredMadeForKids:meta.madeForKids,containsSyntheticMedia:meta.syntheticMedia}}),signal:AbortSignal.timeout(20000)});
 void response.body?.cancel().catch(()=>{});
 if(!response.ok)throw Error('YouTube hat den Upload nicht gestartet.');
 const session=trustedUploadSession(response.headers.get('Location'));
 for(let offset=0;offset<size;){
  if(!allow())throw Error('Upload-Freigabe wurde geändert.');
  const length=Math.min(UPLOAD_CHUNK,size-offset),end=offset+length-1,bytes=new Uint8Array(length);
  const got=await file.read(bytes,0,length,offset);
  if(got.bytesRead!==length||!allow())throw Error('Die Videodatei oder Freigabe wurde geändert.');
  const part=await fetcher(session,{...opts,method:'PUT',headers:{...headers,'Content-Type':'video/mp4','Content-Length':String(length),'Content-Range':'bytes '+offset+'-'+end+'/'+size},body:bytes,signal:AbortSignal.timeout(90000)});
  if(part.status===308){
   const reported=part.headers.get('Range');
   void part.body?.cancel().catch(()=>{});
   if(reported!=='bytes=0-'+end||end===size-1)throw Error('YouTube hat einen unerwarteten Upload-Stand gemeldet.');
   offset=end+1;continue;
  }
  if(!part.ok||end!==size-1){void part.body?.cancel().catch(()=>{});throw Error('YouTube hat den Upload nicht eindeutig bestätigt.');}
  const parsed=await part.json();
  if(!parsed||!YOUTUBE_VIDEO_ID.test(parsed.id))throw Error('YouTube hat keine gültige Video-ID zurückgegeben.');
  const privacy=parsed?.status?.privacyStatus;
  return {id:parsed.id as string,privacy:privacy==='private'||privacy==='public'||privacy==='unlisted'?privacy as Visibility:null};
 }
 throw Error('Upload unvollständig.');
}
