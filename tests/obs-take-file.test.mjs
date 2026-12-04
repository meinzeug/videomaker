import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,rm,writeFile,symlink,link,rename,chmod} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {takeDirectory,inspectStoppedTake} from '../deploy/obs-agent/take-file.mjs';

const take='0bbfca9b-1e51-4fe9-98d9-911f5244612d';
const other='9beedee6-9450-4632-9d20-f5a5a57847a6';
const samples=Buffer.from('synthetic take bytes');
const linux=process.platform==='linux';

async function fixture(t) {
 const root=await mkdtemp(join(tmpdir(),'vm-take-test-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const dir=takeDirectory(root,take);
 await mkdir(dir,{mode:0o700});
 return {root,dir,target:join(dir,'capture.mkv')};
}

test('reads only the exact returned descriptor, not a simultaneous neighboring recording',{skip:!linux},async t=>{
 const {root,dir,target}=await fixture(t);
 const neighbor=join(dir,'newer.mp4');
 await writeFile(target,samples);
 await writeFile(neighbor,'unrelated fixture');
 const result=await inspectStoppedTake(root,take,target);
 try {
  assert.equal(result.container,'mkv');
  assert.equal(result.size,samples.length);
  await rename(target,join(dir,'original.mkv'));
  await writeFile(target,'replacement must not be read');
  assert.deepEqual(await result.handle.readFile(),samples);
 } finally {await result.handle.close();}
});

test('rejects sibling takes, relative paths, traversal, missing and unsupported files',{skip:!linux},async t=>{
 const {root,dir,target}=await fixture(t);
 await mkdir(join(root,other),{mode:0o700});
 await writeFile(join(root,other,'capture.mkv'),samples);
 await writeFile(join(dir,'capture.txt'),samples);
 await writeFile(target,samples);
 assert.throws(()=>takeDirectory(root,'../arbitrary'));
 for(const path of [join(root,other,'capture.mkv'),target.replace('/capture','/../'+take+'/capture'),
  'capture.mkv',join(dir,'missing.mkv'),join(dir,'capture.txt')]) {
  await assert.rejects(inspectStoppedTake(root,take,path),/nicht eindeutig/);
 }
});

test('rejects symlinks, hardlinks, directories, FIFOs and non-private take directory',{skip:!linux},async t=>{
 const {root,dir,target}=await fixture(t);
 const source=join(root,'external.mp4');
 await writeFile(source,samples);
 await symlink(source,join(dir,'symlink.mp4'));
 await link(source,join(dir,'hardlink.mp4'));
 await mkdir(join(dir,'dir.mp4'));
 execFileSync('mkfifo',[join(dir,'pipe.mp4')]);
 await symlink(dir,join(root,other));
 for(const name of ['symlink.mp4','hardlink.mp4','dir.mp4','pipe.mp4']){
  await assert.rejects(inspectStoppedTake(root,take,join(dir,name)),/nicht eindeutig/);
 }
 await writeFile(target,samples);
 const alias=join(root,'alias');
 await symlink(root,alias);
 await assert.rejects(inspectStoppedTake(alias,take,join(alias,take,'capture.mkv')),/nicht eindeutig/);
 await assert.rejects(inspectStoppedTake(root,other,join(root,other,'capture.mkv')),/nicht eindeutig/);
 await chmod(dir,0o755);
 await assert.rejects(inspectStoppedTake(root,take,target),/nicht eindeutig/);
});

test('rejects empty or oversized takes without reading the file body',{skip:!linux},async t=>{
 const {root,target}=await fixture(t);
 await writeFile(target,'');
 await assert.rejects(inspectStoppedTake(root,take,target),/nicht eindeutig/);
 await writeFile(target,samples);
 await assert.rejects(inspectStoppedTake(root,take,target,{maxBytes:3n}),/nicht eindeutig/);
});
