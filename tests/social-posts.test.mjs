import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {isSocialPlatform,parseSocialAction} from '../lib/social-posts.ts';
const input=()=>({id:randomUUID(),version:0,projectId:randomUUID(),channelId:randomUUID(),recordingId:null,title:' Test ',caption:' Text ',plannedDay:'',state:'draft'});
test('normalizes draft and keeps platform identity restricted',()=>{
 const draft=input();assert.equal(parseSocialAction(draft).title,'Test');assert.equal(parseSocialAction(draft).caption,'Text');
 for(const p of ['tiktok','youtube','facebook','instagram'])assert.equal(isSocialPlatform(p),true);
 assert.equal(isSocialPlatform('other'),false);assert.equal(isSocialPlatform('__proto__'),false);
});
test('ready state needs a file and caption; invalid dates rejected',()=>{
 const draft=input();assert.throws(()=>parseSocialAction({...draft,state:'ready'}),/Video/);
 assert.throws(()=>parseSocialAction({...draft,plannedDay:'2026-02-29'}),/Planungstag/);
 assert.throws(()=>parseSocialAction({...draft,plannedDay:'2026-04-31'}),/Planungstag/);
 assert.equal(parseSocialAction({...draft,recordingId:randomUUID(),plannedDay:'2028-02-29',state:'ready'}).state,'ready');
});
test('archive needs version; version and text are bounded',()=>{
 const draft=input();assert.deepEqual(parseSocialAction({id:draft.id,version:4,archive:true}),{id:draft.id,version:4,archive:true});
 assert.throws(()=>parseSocialAction({id:draft.id,version:0,archive:true}));
 assert.throws(()=>parseSocialAction({...draft,version:2**53}));
 assert.throws(()=>parseSocialAction({...draft,title:'a\nb'}));assert.throws(()=>parseSocialAction({...draft,caption:'x'.repeat(5001)}));
});
