import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createHash,randomUUID} from 'node:crypto';
import {uploadSealedTake} from '../deploy/obs-agent/take-upload.mjs';

const media=Buffer.from('synthetic media'),sha256=createHash('sha256').update(media).digest('hex');
const projectId=randomUUID(),takeId=randomUUID();
const receipt={id:takeId,projectId,sizeBytes:media.length,sha256};
const options={server:'https://example.test/',token:'a'.repeat(43),projectId,takeId,
 source:{seal:{mime:'video/mp4',sha256,sizeBytes:media.length},openBody:()=>Readable.from([media])}};
test('uses exact authorized project and content, refuses redirect, reuses ID on retry',async()=>{
 const seen=[];
 const request=async(url,o)=>{
  seen.push(o.headers['X-Recording-Id']);
  assert.equal(String(url),'https://example.test/api/projects/'+projectId+'/recordings');
  assert.equal(o.redirect,'error');
  assert.equal(o.headers['X-Content-Sha256'],sha256);
  const bytes=[];for await(const chunk of o.body)bytes.push(chunk);
  assert.deepEqual(Buffer.concat(bytes),media);
  return new Response(JSON.stringify(receipt),{status:seen.length===1?201:200});
 };
 assert.deepEqual(await uploadSealedTake({...options,request}),receipt);
 assert.deepEqual(await uploadSealedTake({...options,request}),receipt);
 assert.deepEqual(seen,[takeId,takeId]);
});

test('rejects invalid endpoints and unconfirmed or oversized receipts',async()=>{
 const request=()=>{throw Error('no request expected');};
 for(const server of ['http://example.test','https://user@example.test','https://example.test/private','https://example.test/#other']){
  await assert.rejects(uploadSealedTake({...options,request,server}),/Aufnahmeziel/);
 }
 await assert.rejects(uploadSealedTake({...options,request:async()=>new Response(JSON.stringify({...receipt,projectId:randomUUID()}))}),/stimmt nicht/);
 await assert.rejects(uploadSealedTake({...options,request:async()=>new Response('x'.repeat(4097))}),/zu groß/);
 await assert.rejects(uploadSealedTake({...options,request:async()=>new Response('',{status:403})}),/HTTP 403/);
});
