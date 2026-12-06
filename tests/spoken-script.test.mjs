import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SPOKEN_SCRIPT_DIRECTION,spokenSentenceLengths,spokenScriptWarning} from '../lib/spoken-script.ts';

test('speech guidance protects source attribution and favors one thought per sentence',()=>{
 assert.match(SPOKEN_SCRIPT_DIRECTION,/Ein Gedanke pro Satz/);
 assert.match(SPOKEN_SCRIPT_DIRECTION,/Nenne Namen oder die Quelle vor der Aussage/);
 assert.match(SPOKEN_SCRIPT_DIRECTION,/Originalzitate nicht/);
});

test('sentence measurement does not split German dates and common abbreviations',()=>{
 assert.deepEqual(spokenSentenceLengths('Am 8. Dezember spricht Dr. Müller. Danach wird gewählt.'),[6,3]);
 assert.equal(spokenScriptWarning('Die Wahl ist geheim. Drei Stimmen fehlen. Sehen wir nach.'),null);
});

test('long passages receive a note without editing the speech',()=>{
 const long=Array(36).fill('Wort').join(' ')+'. Noch ein Satz.';
 assert.match(spokenScriptWarning(long),/1 Satz hat mehr als 24 Wörter/);
});
