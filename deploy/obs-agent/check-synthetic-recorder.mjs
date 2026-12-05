import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {execFileSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {createSyntheticObsRecorder} from './synthetic-obs-recorder.mjs';

const root=await mkdtemp(join(tmpdir(),'videomaker-obs-real-'));
const recorder=createSyntheticObsRecorder(root);
const scope={id:randomUUID(),projectId:randomUUID()};
const controller=new AbortController();
let handle,source;
try{
 assert.equal(await recorder.ready(),true);
 handle=await recorder.start(scope,{signal:controller.signal});
 await delay(1100);
 source=await handle.stop();
 assert.equal(source.seal.mime,'video/mp4');
 const result=join(root,'test.mp4');
 await pipeline(await source.openBody(),createWriteStream(result,{flags:'wx',mode:0o600}));
 const h=createHash('sha256');let n=0;
 for await(const chunk of await source.openBody()){h.update(chunk);n+=chunk.byteLength;}
 assert.equal(h.digest('hex'),source.seal.sha256);
 assert.equal(n,source.seal.sizeBytes);
 const {streams}=JSON.parse(execFileSync('/usr/bin/ffprobe',['-v','error','-show_entries','stream=codec_name,codec_type,width,height','-of','json',result],{encoding:'utf8'}));
 assert.ok(streams.some(x=>x.codec_type==='video'&&x.codec_name==='h264'&&x.width===360&&x.height===640));
 assert.ok(streams.some(x=>x.codec_type==='audio'&&x.codec_name==='aac'));
 console.log('Exklusive OBS-Factory startete und stoppte echtes OBS; exakt diesen Hybrid-MP4-Take mit Bild, Ton und Prüfsumme geprüft.');
}finally{
 controller.abort();
 await source?.close();
 await handle?.abort();
 await rm(root,{force:true,recursive:true});
}
