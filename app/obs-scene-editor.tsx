'use client';
import {useId,useState} from 'react';
import {Layers, Type} from 'lucide-react';
import {parseSceneEdit,type SceneEditorState} from '../deploy/obs-agent/scene-edit-contract.mjs';
import styles from './obs-panel.module.css';

export default function ObsSceneEditor({editor,disabled,command}:{
 editor:SceneEditorState;disabled:boolean;command:(value:object)=>Promise<void>;
}){
 const choicesId=useId(),sceneInputId=useId(),overlaySceneId=useId();
 const [sceneName,setSceneName]=useState(''),[selected,setSelected]=useState('');
 const [overlayName,setOverlayName]=useState(''),[overlayText,setOverlayText]=useState('');
 const scene=editor.scenes.find(s=>s.id===selected);
 const create=parseSceneEdit({type:'sceneEdit',action:'createScene',collection:editor.collection,name:sceneName.trim()});
 const edit=parseSceneEdit({type:'sceneEdit',action:'setText',collection:editor.collection,sceneId:scene?.id,name:overlayName.trim(),text:overlayText.trim()});
 return <div className={styles.editorGrid}>
  <fieldset className={styles.formCard} disabled={disabled}>
   <legend><Layers size={17} aria-hidden="true"/> Eigene OBS-Szene erstellen</legend>
   <p>{editor.collection}. Erstellt eine leere Szene, ohne sie live zu schalten.</p>
   <div className={styles.fields}><label className={styles.field} htmlFor={sceneInputId}>Szenenname</label></div>
   <input className={styles.input} id={sceneInputId} value={sceneName} maxLength={48} placeholder="z. B. Interview" onChange={e=>setSceneName(e.target.value)}/>
   <div className={styles.formActions}><button className={styles.action} type="button" disabled={!create||editor.scenes.some(s=>s.name===sceneName.trim())} onClick={()=>{if(create) void command(create);}}>Szene erstellen</button></div>
  </fieldset>
  <fieldset className={styles.formCard} disabled={disabled||!editor.scenes.length}>
   <legend><Type size={17} aria-hidden="true"/> Text-Overlay</legend>
   <p>Wähle eine eigene Szene und benenne das Overlay. Ein vorhandener Name aktualisiert den Text.</p>
   <div className={styles.fields}><div className={styles.field}>
    <label htmlFor={overlaySceneId}>Eigene Szene</label>
    <select className={styles.input} id={overlaySceneId} value={scene?selected:''} onChange={e=>{setSelected(e.target.value);setOverlayName('');setOverlayText('');}}>
     <option value="">Auswählen…</option>
     {editor.scenes.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
   </div>
   <label className={styles.field}>Overlay-Name <input className={styles.input} value={overlayName} maxLength={32} list={choicesId} onChange={e=>setOverlayName(e.target.value)}/></label>
   <datalist id={choicesId}>{scene?.overlays.map(name=><option key={name} value={name}/>)}</datalist>
   <label className={styles.field}>Neuer Text <input className={styles.input} value={overlayText} maxLength={96} onChange={e=>setOverlayText(e.target.value)}/></label></div>
   <div className={styles.formActions}><button className={styles.action} type="button" disabled={!edit} onClick={()=>{if(edit) void command(edit);}}>{scene?.overlays.includes(overlayName.trim())?'Text ändern':'Overlay erstellen'}</button></div>
  </fieldset>
 </div>;
}
