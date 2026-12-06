export const SCRIPT_TONES=['alltag','hochdeutsch','frech','arrogant','wuetend','aufbrausend','sachlich','humorvoll','empathisch'] as const;
export type ScriptTone=typeof SCRIPT_TONES[number];
export type ScriptOptions={mode:'standard'|'source'|'commentary';scope:'selected'|'web';tones:ScriptTone[];dramaturgy:string;instructions:string;allowIncompleteSources:boolean;useChannelGuidelines?:boolean;targetMinutes?:number};
export class InvalidScriptOptions extends Error {}
export function usesCustomScript(options:ScriptOptions|null):boolean {
 return !!options&&(options.mode!=='standard'||options.tones.length>0||!!options.dramaturgy||!!options.instructions||options.targetMinutes!==undefined);
}

/** Missing options represent pre-existing clients/jobs and preserve their behavior. */
export function normalizeScriptOptions(value:unknown):ScriptOptions|null {
 if(value===undefined||value===null)return null;
 if(!value||typeof value!=='object'||Array.isArray(value))throw new InvalidScriptOptions('Die Skriptvorgaben sind ungültig.');
 const o=value as Record<string,unknown>;
 if(Object.keys(o).some(key=>!['mode','scope','tones','dramaturgy','instructions','allowIncompleteSources','useChannelGuidelines','targetMinutes'].includes(key)))throw new InvalidScriptOptions('Unbekannte Skriptvorgaben.');
 if(typeof o.mode!=='string'||!['standard','source','commentary'].includes(o.mode)||typeof o.scope!=='string'||!['selected','web'].includes(o.scope))throw new InvalidScriptOptions('Bitte einen gültigen Skriptmodus und Quellenumfang wählen.');
 if(!Array.isArray(o.tones)||o.tones.length>SCRIPT_TONES.length||o.tones.some(t=>typeof t!=='string'||!SCRIPT_TONES.includes(t as ScriptTone))||new Set(o.tones).size!==o.tones.length)throw new InvalidScriptOptions('Die Tonfall-Auswahl ist ungültig.');
 if(typeof o.dramaturgy!=='string'||o.dramaturgy.length>600||typeof o.instructions!=='string'||o.instructions.length>2000||typeof o.allowIncompleteSources!=='boolean')throw new InvalidScriptOptions('Die zusätzlichen Skriptvorgaben sind ungültig oder zu lang.');
 if(o.scope==='web'&&o.mode==='source')throw new InvalidScriptOptions('Zum reinen Umformulieren bitte mindestens eine Quelle auswählen.');
 if(o.targetMinutes!==undefined&&!validTargetMinutes(o.targetMinutes))throw new InvalidScriptOptions('Bitte eine Sprechdauer von 0,5 bis 60 Minuten angeben.');
 return {mode:o.mode as ScriptOptions['mode'],scope:o.scope as ScriptOptions['scope'],tones:[...o.tones as ScriptTone[]].sort(),dramaturgy:o.dramaturgy.trim(),instructions:o.instructions.trim(),allowIncompleteSources:o.allowIncompleteSources,...(o.useChannelGuidelines===true?{useChannelGuidelines:true}:{}),...(validTargetMinutes(o.targetMinutes)?{targetMinutes:o.targetMinutes}:{})};
}

export function validTargetMinutes(value:unknown):value is number {
 return typeof value==='number'&&Number.isFinite(value)&&value>=0.5&&value<=60&&Number.isInteger(value*10);
}
export function parseTargetMinutes(value:string):number|undefined|null {
 const clean=value.trim();
 if(!clean)return undefined;
 if(!/^\d{1,2}(?:[.,]\d)?$/u.test(clean))return null;
 const n=Number(clean.replace(',','.'));
 return validTargetMinutes(n)?n:null;
}
export function scriptWordRange(minutes:number) {
 return {min:Math.round(minutes*130),max:Math.round(minutes*150)};
}
export function scriptWordCount(text:string) {
 return (text.match(/[\p{L}\p{N}]+(?:[-’'][\p{L}\p{N}]+)*/gu)||[]).length;
}
export function minutesLabel(minutes:number) {
 return minutes.toLocaleString('de-DE',{maximumFractionDigits:1});
}
export function scriptDurationDirection(minutes:number|undefined) {
 if(minutes===undefined)return '';
 const {min,max}=scriptWordRange(minutes);
 return 'Ausdrückliche Ziel-Sprechdauer für das gesamte Skript: ca. '+minutesLabel(minutes)+' Minuten (Richtwert '+min+' bis '+max+' gesprochene Wörter bei 130–150 Wörtern pro Minute). Begrüßung und Abspann zählen dazu; Metadaten und interne Hinweise nicht. Diese Dauer hat Vorrang vor abweichenden Längenvorgaben des Kanals. Schreibe ohne Füllsätze; fehlende Fakten niemals erfinden, um den Richtwert zu erreichen.';
}
export function scriptPartDurationDirection(minutes:number|undefined,previous:string[],partsLeft:number) {
 if(minutes===undefined)return '';
 const written=previous.reduce((count,text)=>count+scriptWordCount(text),0),{min,max}=scriptWordRange(minutes);
 if(written>=max)return 'Der Wort-Richtwert ist bereits erreicht. Bringe den aktuellen Teil knapp und ohne Wiederholung zu seinem notwendigen Abschluss.';
 return 'Auf diesen Teil entfallen ungefähr '+Math.max(1,Math.round((min-written)/partsLeft))+' bis '+Math.max(1,Math.round((max-written)/partsLeft))+' gesprochene Wörter. Plane die übrigen Teile mit ein; schreibe hier nicht noch einmal das Wortbudget des gesamten Skripts.';
}
