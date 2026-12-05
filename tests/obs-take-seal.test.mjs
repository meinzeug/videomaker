import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {mkdtemp,mkdir,readFile,rm,writeFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {sealStoppedTake} from '../deploy/obs-agent/take-seal.mjs';

const linux=process.platform==='linux';
// Synthetic ISO Base Media header, not a decodable movie.
const fixture=Buffer.concat([Buffer.from([0,0,0,24]),Buffer.from('ftypisom0000isommp42example clip bytes')]);
const read=async s=>Buffer.concat(await Array.fromAsync(s));
async function inputs(t){
 const root=await mkdtemp(join(tmpdir(),'vm-seal-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const take=randomUUID(),dir=join(root,take);
 await mkdir(dir,{mode:0o700});
 return {root,take,dir,outputPath:join(dir,'recording.mp4')};
}

test('produces the exact bytes on retry and leaves neighboring clip and original untouched',{skip:!linux},async t=>{
 const {root,take,dir,outputPath}=await inputs(t);
 const neighbor=join(dir,'manual.mp4');
 await writeFile(neighbor,Buffer.concat([fixture,Buffer.from('different')]));
 await writeFile(outputPath,fixture);
 const result=await sealStoppedTake(root,take,outputPath);
 try{
  assert.deepEqual(result.seal,{mime:'video/mp4',sha256:createHash('sha256').update(fixture).digest('hex'),sizeBytes:fixture.length});
  assert.deepEqual(await read(await result.openBody()),fixture);
  assert.deepEqual(await read(await result.openBody()),fixture);
  assert.deepEqual(await readFile(outputPath),fixture);
  assert.notDeepEqual(await readFile(neighbor),fixture);
 }finally{await result.close();}
});

test('rejects renamed or changed bodies, mismatched header, and MKV without a remux',{skip:!linux},async t=>{
 const {root,take,dir,outputPath}=await inputs(t);
 await writeFile(outputPath,'not a video');
 await assert.rejects(sealStoppedTake(root,take,outputPath),/nicht stabil/);
 await writeFile(join(dir,'file.mkv'),fixture);
 await assert.rejects(sealStoppedTake(root,take,join(dir,'file.mkv')),/nicht stabil/);
 await writeFile(outputPath,fixture);
 const result=await sealStoppedTake(root,take,outputPath);
 try{
  await rename(outputPath,join(dir,'old.mp4'));
  await writeFile(outputPath,Buffer.concat([fixture,Buffer.from('other')]));
  await assert.rejects(result.openBody(),/nicht stabil/);
 }finally{await result.close();}
});

test('aborting a body does not close the descriptor or change the next attempt',{skip:!linux},async t=>{
 const {root,take,outputPath}=await inputs(t);
 const clip=Buffer.concat([fixture,Buffer.alloc(1_000_000,42)]);
 await writeFile(outputPath,clip);
 const result=await sealStoppedTake(root,take,outputPath);
 try{
  const body=await result.openBody();
  for await(const chunk of body){assert.ok(chunk.length<clip.length);break;}
  assert.deepEqual(await read(await result.openBody()),clip);
 }finally{await result.close();}
});
