import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import Database from 'better-sqlite3';
import {beginYouTube,checkYouTube,clearYouTube,configuredYouTube,connectYouTube,consumeYouTube,readYouTube,YOUTUBE_SCOPE} from '../lib/youtube-oauth.ts';
const env={YOUTUBE_CLIENT_ID:'test-app.apps.googleusercontent.com',YOUTUBE_CLIENT_SECRET:'fixture-secret',YOUTUBE_CREDENTIAL_KEY:'2a'.repeat(32),VIDEOMAKER_PUBLIC_ORIGIN:'https://studio.example.com/'};
const cfg=configuredYouTube(env),clock=()=>Date.now(),session='session-one',allowed=()=>true;
const yt='UC'+'a'.repeat(22),yt2='UC'+'b'.repeat(22);
const channel=(id=yt,handle='@studio')=>({id,snippet:{title:'Published channel title',customUrl:handle}});
const REFRESH='refresh-fixture-never-returned-to-client';
function fixture(handle='@studio'){
 const db=new Database(':memory:');
 db.exec('CREATE TABLE channels(id TEXT PRIMARY KEY,platform TEXT,handle TEXT)');
 const id=randomUUID();db.prepare('INSERT INTO channels VALUES(?,?,?)').run(id,'youtube',handle);
 return {db,id};
}
function provider({scope=YOUTUBE_SCOPE,channels=[channel()],onChannel}={}){
 const calls=[];
 const fn=async (url,options)=>{
  calls.push({url,options});
  if(url==='https://oauth2.googleapis.com/token')return Response.json({scope,access_token:'access-fixture-not-a-production-token',refresh_token:REFRESH});
  onChannel?.();
  return Response.json({items:channels});
 };
 return {fn,calls};
}
test('configuration is explicit, never falls back to Google account credentials',()=>{
 assert.equal(configuredYouTube({...env,YOUTUBE_CREDENTIAL_KEY:''}),null);
 assert.equal(configuredYouTube({...env,VIDEOMAKER_PUBLIC_ORIGIN:'https://studio.example.com/else'}),null);
 assert.equal(configuredYouTube({...env,VIDEOMAKER_PUBLIC_ORIGIN:'http://studio.example.com'}),null);
 assert.equal(cfg.redirect,'https://studio.example.com/api/channels/youtube/callback');
});
test('start uses only read scope and S256, state is hashed, bound to session and single-use',()=>{
 const {db,id}=fixture();try{
  const time=clock(),url=new URL(beginYouTube(db,id,session,cfg,time,allowed));
  assert.equal(url.origin,'https://accounts.google.com');
  assert.equal(url.searchParams.get('scope'),YOUTUBE_SCOPE);
  assert.equal(url.searchParams.get('code_challenge_method'),'S256');
  const state=url.searchParams.get('state'),hashed=createHash('sha256').update(state).digest('hex');
  assert.equal(db.prepare('SELECT state_hash FROM youtube_oauth_pending').get().state_hash,hashed);
  assert.throws(()=>consumeYouTube(db,state,'wrong-cookie',time+1,allowed),/expired/);
  const pending=consumeYouTube(db,state,session,time+2,allowed);
  assert.equal(url.searchParams.get('code_challenge'),createHash('sha256').update(pending.verifier).digest('base64url'));
  assert.throws(()=>consumeYouTube(db,state,session,time+3,allowed),/expired/);
 }finally{db.close();}
});
test('verifies owned channel by handle; encrypts refresh credential and checks via exact Google endpoints',async()=>{
 const {db,id}=fixture();try{
  const url=new URL(beginYouTube(db,id,session,cfg,clock(),allowed)),pending=consumeYouTube(db,url.searchParams.get('state'),session,clock(),allowed);
  const mock=provider({channels:[channel(yt2,'@other'),channel()]});
  const result=await connectYouTube(db,pending,'auth-code-fixture',cfg,allowed,mock.fn);
  assert.equal(result.youtubeId,yt);
  assert.deepEqual(readYouTube(db,id),result);
  assert.ok(!JSON.stringify(result).includes(REFRESH));
  assert.notEqual(db.prepare('SELECT credential FROM youtube_connections').get().credential,REFRESH);
  assert.equal(mock.calls[0].options.body.get('code_verifier'),pending.verifier);
  assert.equal(mock.calls[1].options.headers.Authorization,'Bearer access-fixture-not-a-production-token');
  assert.equal((await checkYouTube(db,id,cfg,allowed,mock.fn)).youtubeId,yt);
  assert.equal(mock.calls[2].options.body.get('refresh_token'),REFRESH);
  clearYouTube(db,id);assert.equal(readYouTube(db,id),null);
 }finally{db.close();}
});
test('rejects scope expansion, wrong account, ambiguous channels, and disconnect during exchange',async()=>{
 for(const data of [
  {options:{scope:YOUTUBE_SCOPE+' upload-scope'},error:/failed/},
  {options:{channels:[channel(yt2,'@other')]},error:/channel_mismatch/},
  {options:{channels:[channel(),channel(yt2,'@studio')]},error:/channel_mismatch/},
  {disconnect:true,error:/expired/},
 ]){
  const {db,id}=fixture();try{
   const url=new URL(beginYouTube(db,id,session,cfg,clock(),allowed)),pending=consumeYouTube(db,url.searchParams.get('state'),session,clock(),allowed);
   const p=provider(data.disconnect?{onChannel:()=>clearYouTube(db,id)}:data.options);
   await assert.rejects(connectYouTube(db,pending,'auth-code-fixture',cfg,allowed,p.fn),data.error);
   assert.equal(readYouTube(db,id),null);
  }finally{db.close();}
 }
});

test('upload requires its own consent for the exact connected YouTube channel and preserves read credentials',async()=>{
 const {YOUTUBE_UPLOAD_SCOPE,hasYouTubeUpload,uploadYouTubeAccess}=await import('../lib/youtube-oauth.ts');
 const previous=process.env.VIDEOMAKER_YOUTUBE_UPLOAD;
 const {db,id}=fixture();
 const begin=(mode='read')=>{
  const u=new URL(beginYouTube(db,id,session,cfg,clock(),allowed,mode));
  return {u,p:consumeYouTube(db,u.searchParams.get('state'),session,clock(),allowed)};
 };
 try{
  delete process.env.VIDEOMAKER_YOUTUBE_UPLOAD;
  assert.throws(()=>begin('upload'),/not_configured/);
  const initial=await connectYouTube(db,begin().p,'auth-code-fixture',cfg,allowed,provider().fn);
  const stored=db.prepare('SELECT credential FROM youtube_connections').get().credential;
  process.env.VIDEOMAKER_YOUTUBE_UPLOAD='1';
  const combined=YOUTUBE_UPLOAD_SCOPE+' '+YOUTUBE_SCOPE;
  const mock=provider({scope:combined});
  const grant=begin('upload');
  assert.equal(grant.u.searchParams.get('scope'),YOUTUBE_SCOPE+' '+YOUTUBE_UPLOAD_SCOPE);
  await assert.rejects(connectYouTube(db,grant.p,'auth-code-fixture',cfg,allowed,provider({scope:combined,channels:[channel(yt2,'@studio')]}).fn),/channel_mismatch/);
  assert.equal(hasYouTubeUpload(db,id),false);
  await assert.rejects(connectYouTube(db,begin('upload').p,'auth-code-fixture',cfg,allowed,provider().fn),/failed/);
  await connectYouTube(db,begin('upload').p,'auth-code-fixture',cfg,allowed,mock.fn);
  assert.equal(hasYouTubeUpload(db,id),true);
  assert.deepEqual(readYouTube(db,id),initial);
  assert.equal(db.prepare('SELECT credential FROM youtube_connections').get().credential,stored);
  assert.notEqual(db.prepare('SELECT credential FROM youtube_upload_connections').get().credential,stored);
  assert.equal((await uploadYouTubeAccess(db,id,cfg,allowed,mock.fn)).identity.youtubeId,yt);
  clearYouTube(db,id);
  assert.equal(hasYouTubeUpload(db,id),false);
 }finally{
  db.close();
  if(previous===undefined)delete process.env.VIDEOMAKER_YOUTUBE_UPLOAD;
  else process.env.VIDEOMAKER_YOUTUBE_UPLOAD=previous;
 }
});
