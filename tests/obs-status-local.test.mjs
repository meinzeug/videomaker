import test from 'node:test';
import assert from 'node:assert/strict';
import {chmod,mkdtemp,readFile,readdir,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {makeStatusReporter,statusFilename} from '../deploy/obs-agent/status-local.mjs';

test('local tray status is private, throttled and immediate on state changes',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'vm-obs-status-'));
 t.after(()=>rm(dir,{force:true,recursive:true}));
 let now=1000;
 const set=makeStatusReporter(dir,()=>now);
 const path=join(dir,statusFilename);
 await set(true,true);
 assert.deepEqual(JSON.parse(await readFile(path)),{updatedAt:1000,serverReachable:true,obsConnected:true});
 assert.equal((await stat(path)).mode&0o777,0o600);
 now=3000;
 await set(true,true);
 assert.equal(JSON.parse(await readFile(path)).updatedAt,1000);
 await set(false,true);
 assert.deepEqual(JSON.parse(await readFile(path)),{updatedAt:3000,serverReachable:false,obsConnected:true});
 assert.deepEqual(await readdir(dir),[statusFilename]);
});

test('skips missing or non-private runtime directories',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'vm-obs-status-'));
 t.after(()=>rm(dir,{force:true,recursive:true}));
 await chmod(dir,0o755);
 await makeStatusReporter(dir)(true,true);
 await makeStatusReporter(undefined)(true,true);
 assert.deepEqual(await readdir(dir),[]);
});
