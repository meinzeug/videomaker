import test from 'node:test';
import assert from 'node:assert/strict';
import {trustedUploadSession,uploadYouTubeFile,youtubeUploadInput,UPLOAD_CHUNK} from '../lib/youtube-upload-transfer.ts';

const yes={confirm:true,madeForKids:false,syntheticMedia:true,privacy:'private'};
const video='aB1CD-e_Fg9';
const url='https://www.googleapis.com/upload/youtube/v3/videos?upload_id=test-session';
const input=youtubeUploadInput(yes,'Titel','Beschreibung');
test('a specific visibility and explicit publication disclosures are required',()=>{
 assert.equal(input.privacy,'private');
 assert.throws(()=>youtubeUploadInput({...yes,privacy:'anyone'},'Titel',''),/Sichtbarkeit/);
 assert.equal(youtubeUploadInput({...yes,privacy:'public'},'Titel','').privacy,'public');
 assert.throws(()=>youtubeUploadInput({...yes,confirm:false},'Titel',''),/ausdrücklich/);
 assert.throws(()=>youtubeUploadInput({...yes,syntheticMedia:undefined},'Titel',''),/ausdrücklich/);
 assert.throws(()=>youtubeUploadInput(yes,'a'.repeat(101),''),/100 Zeichen/);
});
test('refuses to send bearer or file off the verified Google upload origins',async()=>{
 for(const bad of ['https://www.googleapis.com.evil.example/upload/youtube/v3/videos?upload_id=x','http://www.googleapis.com/upload/youtube/v3/videos?upload_id=x','https://www.googleapis.com:444/upload/youtube/v3/videos?upload_id=x','https://www.googleapis.com/other?upload_id=x','https://p@www.googleapis.com/upload/youtube/v3/videos?upload_id=x'])assert.throws(()=>trustedUploadSession(bad));
 let calls=0;
 await assert.rejects(uploadYouTubeFile({read:async()=>{throw Error('must not read')}},3,input,'fake',()=>true,async()=>{
  calls++;return new Response(null,{status:200,headers:{Location:'https://evil.example/upload/youtube/v3/videos?upload_id=x'}});
 }),/Ungültige Upload-Sitzung/);
 assert.equal(calls,1);
});
test('streams bounded chunks and checks exact offsets and actual privacy result',async()=>{
 let calls=0;
 const size=UPLOAD_CHUNK+7;
 const result=await uploadYouTubeFile({read:async(buffer,_off,len)=>{buffer[0]=42;return {bytesRead:len}}},size,input,'fake',()=>true,async(u,o)=>{
  calls++;
  assert.equal(o.redirect,'manual');
  assert.equal(o.headers.Authorization,'Bearer fake');
  if(calls===1){
   assert.match(u,/uploadType=resumable/);
   assert.deepEqual(JSON.parse(o.body).status,{privacyStatus:'private',selfDeclaredMadeForKids:false,containsSyntheticMedia:true});
   return new Response(null,{status:200,headers:{Location:url}});
  }
  assert.equal(u,url);
  if(calls===2){
   assert.equal(o.body.length,UPLOAD_CHUNK);
   assert.equal(o.headers['Content-Range'],'bytes 0-'+(UPLOAD_CHUNK-1)+'/'+size);
   return new Response(null,{status:308,headers:{Range:'bytes=0-'+(UPLOAD_CHUNK-1)}});
  }
  assert.equal(o.body.length,7);
  assert.equal(o.headers['Content-Range'],'bytes '+UPLOAD_CHUNK+'-'+(size-1)+'/'+size);
  return Response.json({id:video,status:{privacyStatus:'private'}});
 });
 assert.deepEqual(result,{id:video,privacy:'private'});
 assert.equal(calls,3);
});
test('a session revocation stops before the next media chunk',async()=>{
 let calls=0;
 await assert.rejects(uploadYouTubeFile({read:async()=>{throw Error('must not read')}},3,input,'fake',()=>calls===0,async()=>{
  calls++;return new Response(null,{status:200,headers:{Location:url}});
 }),/Freigabe/);
 assert.equal(calls,1);
});
