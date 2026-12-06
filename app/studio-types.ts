import type { ResearchReport } from '@/lib/research';
export type Source={title:string;url:string;source:string;date:string;description:string};
export type Pack={id:string;created_at:string;title:string;angle:string;sources:Source[]};
export type Project={id:string;title:string;created_at:string;sources:Source[];content:{titles:string[];thumbnail:string;broll:string[];script:string;script_options?:{targetMinutes?:number};research?:ResearchReport;image_mode?:'render'|'descriptions';generation_warnings?:string[];pin_kommentar?:string;hinweise_fuer_dennis?:string[];generation_original_script?:string;quellenbelege?:unknown}};
