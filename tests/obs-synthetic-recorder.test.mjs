import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,chmod,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createLocalSyntheticTakePump,createSyntheticObsRecorder} from '../deploy/obs-agent/synthetic-obs-recorder.mjs';

test('cannot post a synthetic recording to a production hostname',()=>{
 assert.throws(()=>createLocalSyntheticTakePump({server:'https://videomaker.dorfspy.de',workspace:'/tmp'}),/lokale Tests/);
});
test('refuses a shared root before starting any recorder, even for an otherwise valid take',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'vm-isolated-perm-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 await chmod(dir,0o755);
 const factory=createSyntheticObsRecorder(dir);
 assert.equal(await factory.ready(),false);
 await assert.rejects(factory.start({id:'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'}),/nicht bestätigt/);
});
