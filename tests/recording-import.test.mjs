import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inspectRecordingImport,MAX_IMPORT_BYTES} from '../lib/recording-import.ts';

test('validates MP4 and WebM bytes regardless of browser-supplied MIME',async()=>{
 const mp4=new File([Uint8Array.of(0,0,0,24,102,116,121,112,105,115,111,109,0,0,0,0)],'Test.MP4',{type:'application/octet-stream'});
 const webm=new File([Uint8Array.of(0x1a,0x45,0xdf,0xa3,0x92,0x42,0x82,0x84,0x77,0x65,0x62,0x6d)],'Test.webm');
 assert.equal(await inspectRecordingImport(mp4),'video/mp4');
 assert.equal(await inspectRecordingImport(webm),'video/webm');
 assert.equal(mp4.name,'Test.MP4');
});
test('refuses unsupported, disguised, empty and oversized files',async()=>{
 await assert.rejects(inspectRecordingImport(new File(['x'],'a.mkv')),/MKV/);
 await assert.rejects(inspectRecordingImport(new File(['x'],'a.jpg')),/Video/);
 await assert.rejects(inspectRecordingImport(new File(['x'],'fake.webm')),/Dateiinhalt/);
 await assert.rejects(inspectRecordingImport(new File([],'empty.mp4')),/leer/);
 await assert.rejects(inspectRecordingImport({name:'huge.mp4',size:MAX_IMPORT_BYTES+1}),/Limit/);
});
