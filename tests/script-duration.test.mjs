import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeScriptOptions,parseTargetMinutes,scriptDurationDirection,scriptPartDurationDirection,scriptWordRange} from '../lib/script-options.ts';
const base={mode:'standard',scope:'selected',tones:[],dramaturgy:'',instructions:'',allowIncompleteSources:false};
test('duration is optional and parses decimal commas',()=>{
 assert.equal(parseTargetMinutes(''),undefined);
 assert.equal(parseTargetMinutes('2,5'),2.5);
 assert.equal(parseTargetMinutes('0.5'),0.5);
 assert.equal(parseTargetMinutes('60'),60);
 assert.deepEqual(normalizeScriptOptions(base),base);
 assert.equal(normalizeScriptOptions({...base,targetMinutes:2.5}).targetMinutes,2.5);
 for(const bad of ['0','6e1','61','1.25','-2'])assert.equal(parseTargetMinutes(bad),null);
 for(const bad of [null,'2.5',-1,71,NaN])assert.throws(()=>normalizeScriptOptions({...base,targetMinutes:bad}),/Sprechdauer/);
});
test('duration addresses the total and guides the remaining parts without filling with made-up material',()=>{
 assert.deepEqual(scriptWordRange(5),{min:650,max:750});
 assert.equal(scriptDurationDirection(undefined),'');
 assert.match(scriptDurationDirection(5),/gesamte Skript.*650 bis 750.*Abspann/);
 assert.match(scriptPartDurationDirection(5,[Array(350).fill('Wort').join(' ')],2),/150 bis 200/);
 assert.match(scriptPartDurationDirection(1,[Array(200).fill('Wort').join(' ')],1),/bereits erreicht/);
});
