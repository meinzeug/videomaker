import type {Metadata} from 'next';
import {notFound,redirect} from 'next/navigation';
import {authorized} from '@/lib/auth';
import db from '@/lib/db';
import {Workspace} from '@/app/video-editor';

export const dynamic='force-dynamic';
export const metadata:Metadata={
 title:'Videoeditor | Kontrakurs Studio',
 robots:{index:false,follow:false},
};

export default async function EditorPage({params,searchParams}:{
 params:Promise<{projectId:string}>;
 searchParams:Promise<{format?:string|string[]}>;
}){
 if(!await authorized())redirect('/');
 const [{projectId},{format}]=await Promise.all([params,searchParams]);
 if(!/^[A-Za-z0-9_-]{1,100}$/.test(projectId))notFound();
 const project=db().prepare('SELECT id,title FROM projects WHERE id=?').get(projectId) as {id:string;title:string}|undefined;
 if(!project)notFound();
 return <main className="vm-editor-full">
  <header className="vm-editor-full-header">
   <a className="vm-editor-full-brand" href="/" aria-label="Zurück zu Videomaker">KONTRAKURS<span>.</span></a>
   <div><p>SCHNITTPLATZ</p><h1>{project.title}</h1></div>
  </header>
  <Workspace project={project} initialFormat={format==='landscape'?'landscape':'vertical'}/>
 </main>;
}
