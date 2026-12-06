import {scriptWordCount} from './script-options.ts';

/** Editorial guidance, not a length cap or a fact source. */
export const SPOKEN_SCRIPT_DIRECTION = [
 'Schreibe für die Stimme und fürs erste Hören, nicht wie für einen Zeitungsartikel.',
 'Ein Gedanke pro Satz. Nutze überwiegend 7 bis 15 Wörter; wenn ein Satz länger als etwa 20 Wörter wird, prüfe, ob er sich an einer natürlichen Pause in zwei Sätze teilt. Wechsle kurze und mittellange Sätze, damit es nicht abgehackt klingt.',
 'Setze Subjekt und aktives Verb früh. Tausche Behörden- und Schriftsprache gegen konkrete Verben: Die CDU warnt statt die CDU vertritt ihre Haltung. Verwende keine Ketten von dass-, wenn- und Relativsätzen.',
 'Erkläre eine Sache nach der anderen. Bei Zahlen nenne erst, worum es geht, dann die Zahl und in einem neuen Satz, was sie bedeutet. Nenne Namen oder die Quelle vor der Aussage. Lass dabei Bedingungen und den Unterschied zwischen Behauptung, Prognose und Tatsache nicht weg.',
 'Kurze Absätze markieren natürliche Atempausen. Streiche überflüssige Wiederholungen und Übergänge wie nun ist festzuhalten. Prüfe den Abschnitt vor der Ausgabe leise im Kopf, als würdest du ihn einem Menschen erzählen: Wenn du zum Verstehen zurückspringen oder mitten im Satz Luft holen müsstest, formuliere ihn um.',
 'Bewahre die gewünschte Sprechdauer mit nützlicher Einordnung, nicht mit Fülltext. Verändere bestätigte Originalzitate nicht; wenn sie schwer zu sprechen sind, gib sie stattdessen klar als sinngemäße Wiedergabe wieder. Keine Regieanweisungen im Sprechertext.',
].join(' ');

export function spokenSentenceLengths(text:string):number[] {
 const segmenter=new Intl.Segmenter('de',{granularity:'sentence'});
 // Protect common numbered dates, decimal dates and abbreviations from segmentation.
 const normalized=text.replace(/\b(\d{1,2})\.(?=\s+(?:Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember)\b|\d)/giu,'$1').replace(/\b(?:z\.\s*B\.|d\.\s*h\.|bzw\.|ca\.|Dr\.|Prof\.)/gu,m=>m.replace(/\./g,''));
 return Array.from(segmenter.segment(normalized),segment=>scriptWordCount(segment.segment)).filter(Boolean);
}
export function spokenScriptWarning(text:string):string|null {
 const long=spokenSentenceLengths(text).filter(words=>words>24);
 return long.length>=2||long.some(words=>words>34)?'Vor dem Einsprechen prüfen: '+long.length+(long.length===1?' Satz hat':' Sätze haben')+' mehr als 24 Wörter. Lange Sätze lassen sich oft an einer natürlichen Pause teilen.':null;
}
