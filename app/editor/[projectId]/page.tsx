import type {Metadata} from 'next';
import {notFound,redirect} from 'next/navigation';
import {authorized} from '@/lib/auth';
import db from '@/lib/db';
import {isRecordingId} from '@/lib/recordings';
import {Workspace,type EditorRecording} from '@/app/video-editor';

export const dynamic='force-dynamic';
export const metadata:Metadata={
 title:'FreeCut',
 description:'FreeCut Videoeditor',
 icons:{icon:'/editor-assets/favicon.svg'},
 robots:{index:false,follow:false},
};

export default async function EditorPage({params,searchParams}:{
 params:Promise<{projectId:string}>;
 searchParams:Promise<{format?:string|string[];recording?:string|string[]}>;
}){
 if(!await authorized())redirect('/');
 const [{projectId},{format,recording}]=await Promise.all([params,searchParams]);
 if(!/^[A-Za-z0-9_-]{1,100}$/.test(projectId))notFound();
 const database=db();
 const project=database.prepare('SELECT id,title FROM projects WHERE id=?').get(projectId) as {id:string;title:string}|undefined;
 if(!project)notFound();
 let initialRecording:EditorRecording|undefined;
 if(recording!==undefined){
  if(typeof recording!=='string'||!isRecordingId(recording))notFound();
  initialRecording=database.prepare('SELECT id,mime,size,created_at FROM project_recordings WHERE id=? AND project_id=?').get(recording,projectId) as EditorRecording|undefined;
  if(!initialRecording)notFound();
 }
 return <Workspace project={project} initialFormat={format==='landscape'?'landscape':'vertical'} initialRecording={initialRecording}/>;
}
