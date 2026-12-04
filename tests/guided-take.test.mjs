import {test} from 'node:test';
import assert from 'node:assert/strict';
import {guidedCountdownMs,guidedTakeStep} from '../lib/guided-take.ts';
test('the countdown never starts early and catches up after timer delay',()=>{
 const end=1000+guidedCountdownMs;
 assert.deepEqual(guidedTakeStep(end,1000,true),{type:'count',seconds:3});
 assert.deepEqual(guidedTakeStep(end,3200,true),{type:'count',seconds:1});
 assert.deepEqual(guidedTakeStep(end,3999,true),{type:'count',seconds:1});
 assert.deepEqual(guidedTakeStep(end,4010,true),{type:'start'});
});
test('a hidden tab cannot start a camera recording even at the deadline',()=>{
 assert.deepEqual(guidedTakeStep(4000,4001,false),{type:'cancel'});
});
