export const MAX_TRIM_SECONDS=600;
export const MIN_TRIM_SECONDS=0.1;
export function parseTrimRange(input:unknown){
 if(!input || typeof input!=='object')throw new Error('Ungültiger Schnittbereich.');
 const {start,end}=input as Record<string,unknown>;
 if(typeof start!=='number'||typeof end!=='number'||!Number.isFinite(start)||!Number.isFinite(end)||start<0||end>Number.MAX_SAFE_INTEGER/1000)throw new Error('Bitte einen gültigen Schnittbereich wählen.');
 // FFmpeg receives millisecond precision; validate the values it will actually use.
 const startMs=Math.round(start*1000),endMs=Math.round(end*1000);
 if(endMs-startMs<MIN_TRIM_SECONDS*1000||endMs-startMs>MAX_TRIM_SECONDS*1000)throw new Error('Bitte einen Bereich zwischen 0,1 Sekunden und zehn Minuten wählen.');
 return {start:startMs/1000,end:endMs/1000};
}

export const TRIM_EXPORT_PRESETS = ['original','vertical','landscape'] as const;
export type TrimExportPreset = typeof TRIM_EXPORT_PRESETS[number];
const exportFrame = {
 vertical:{width:1080,height:1920},
 landscape:{width:1920,height:1080},
} as const;

export function parseTrimExport(input:unknown):{start:number;end:number;preset:TrimExportPreset} {
 const range=parseTrimRange(input);
 const {preset}=input as Record<string,unknown>;
 if(preset===undefined||preset==='original')return {...range,preset:'original' as const};
 if(preset!=='vertical'&&preset!=='landscape')throw new Error('Nicht unterstütztes Exportformat.');
 return {...range,preset};
}

/** Fit into a constant canvas without cropping or stretching. DAR honors non-square input pixels. */
export function trimExportArgs(preset:TrimExportPreset):string[] {
 if(preset==='original')return [];
 const {width:w,height:h}=exportFrame[preset];
 return ['-vf',`scale=w='max(2,trunc(min(${w},${h}*dar)/2)*2)':h='max(2,trunc(min(${h},${w}/dar)/2)*2)',setsar=1,pad=${w}:${h}:trunc((ow-iw)/4)*2:trunc((oh-ih)/4)*2:black`];
}

export function matchesTrimExport(preset:TrimExportPreset, output:TrimMediaInfo):boolean {
 if(preset==='original')return true;
 const {width,height}=exportFrame[preset];
 return output.width===width&&output.height===height&&output.squarePixels;
}

export type TrimMediaInfo={duration:number|null;videoDuration:number|null;audioDuration:number|null;audio:boolean;frameRate:number|null;width:number;height:number;squarePixels:boolean};
/** Parse ffprobe's bounded JSON. Only streaming WebM may omit a source duration. */
export function parseTrimProbe(output:string,allowUnknownDuration=false):TrimMediaInfo {
 const info=JSON.parse(output) as {format?:{duration?:string};streams?:Array<{codec_type?:string;width?:number;height?:number;avg_frame_rate?:string;duration?:string;sample_aspect_ratio?:string}>};
 const positive=(value:string|undefined)=>{const number=Number(value);return Number.isFinite(number)&&number>0?number:null;};
 const duration=positive(info.format?.duration),streams=info.streams||[],video=streams.find(stream=>stream.codec_type==='video'),audio=streams.find(stream=>stream.codec_type==='audio');
 if((duration===null&&!allowUnknownDuration)||!video||!Number.isInteger(video.width)||!Number.isInteger(video.height))throw new Error('Ungültige Videodaten.');
 const width=video.width!,height=video.height!;
 if(width<1||height<1||width>3840||height>3840||width*height>3840*2160)throw new Error('Nicht unterstützte Videoabmessungen.');
 const [n,d]=(video.avg_frame_rate||'0/0').split('/').map(Number);
 if(Number.isFinite(n)&&Number.isFinite(d)&&d>0&&n/d>120)throw new Error('Nicht unterstützte Bildrate.');
 const frameRate=Number.isFinite(n)&&Number.isFinite(d)&&d>0&&n>0?n/d:null;
 return {duration,videoDuration:positive(video.duration),audioDuration:positive(audio?.duration),audio:!!audio,frameRate,width,height,squarePixels:video.sample_aspect_ratio==='1:1'};
}

/** Reject incomplete output and missing/short audio; allow only frame-rounding tolerance. */
export function isTrimComplete(source:TrimMediaInfo,output:TrimMediaInfo,seconds:number):boolean {
 if(!Number.isFinite(seconds))return false;
 const milliseconds=Math.round(seconds*1000);
 if(milliseconds<MIN_TRIM_SECONDS*1000||milliseconds>MAX_TRIM_SECONDS*1000)return false;
 const requested=milliseconds/1000;
 const fps=source.frameRate||output.frameRate;
 const tolerance=Math.min(0.2,Math.max(0.05,(fps?1/fps:0.05)+0.03));
 return output.duration!==null&&output.videoDuration!==null&&output.videoDuration+tolerance>=requested&&
  (!source.audio||(output.audio&&output.audioDuration!==null&&output.audioDuration+0.12>=requested));
}
