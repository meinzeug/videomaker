export const MAX_IMPORT_BYTES=1024*1024*1024;
type ImportMime='video/mp4'|'video/webm';
const sequence=(bytes:Uint8Array,start:number,expected:number[])=>expected.every((byte,i)=>bytes[start+i]===byte);
const ascii=(value:string)=>Array.from(value,ch=>ch.charCodeAt(0));

/** Browser preflight only. The server still checks request, size and digest through its normal upload pipeline. */
export async function inspectRecordingImport(file:Blob&{name:string}):Promise<ImportMime>{
 if(file.size===0)throw Error('Die Datei ist leer.');
 if(file.size>MAX_IMPORT_BYTES)throw Error('Die Aufnahme überschreitet das Limit von 1 GB.');
 const extension=file.name.toLowerCase().split('.').pop();
 if(extension==='mkv')throw Error('OBS-MKV wird noch nicht direkt unterstützt. Nutze eine MP4- oder WebM-Fassung.');
 if(extension!=='mp4'&&extension!=='webm')throw Error('Wähle eine MP4- oder WebM-Videodatei.');
 const bytes=new Uint8Array(await file.slice(0,4096).arrayBuffer());
 if(extension==='mp4'&&bytes.length>=16&&sequence(bytes,4,ascii('ftyp')))return 'video/mp4';
 if(extension==='webm'&&sequence(bytes,0,[0x1a,0x45,0xdf,0xa3])){
  const docType=[0x42,0x82,0x84,...ascii('webm')];
  for(let i=4;i<=bytes.length-docType.length;i++)if(sequence(bytes,i,docType))return 'video/webm';
 }
 throw Error('Der Dateiinhalt passt nicht zum gewählten Videoformat.');
}
