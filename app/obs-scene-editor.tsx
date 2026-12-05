'use client';
import {useId,useState} from 'react';
import {parseSceneEdit,type SceneEditorState} from '../deploy/obs-agent/scene-edit-contract.mjs';

export default function ObsSceneEditor({editor,disabled,command}:{
 editor:SceneEditorState;disabled:boolean;command:(value:object)=>Promise<void>;
}){
 const choicesId=useId();
 const [sceneName,setSceneName]=useState(''),[selected,setSelected]=useState('');
 const [overlayName,setOverlayName]=useState(''),[overlayText,setOverlayText]=useState('');
 const scene=editor.scenes.find(s=>s.id===selected);
 const create=parseSceneEdit({type:'sceneEdit',action:'createScene',collection:editor.collection,name:sceneName.trim()});
 const edit=parseSceneEdit({type:'sceneEdit',action:'setText',collection:editor.collection,sceneId:scene?.id,name:overlayName.trim(),text:overlayText.trim()});
 return <>
  <fieldset className="obs-layout-options" disabled={disabled}>
   <legend>Eigene OBS-Szene erstellen</legend>
   <p>{editor.collection}. Erstellt eine leere Szene, ohne sie live zu schalten.</p>
   <label>Szenenname <input value={sceneName} maxLength={48} placeholder="z. B. Interview" onChange={e=>setSceneName(e.target.value)}/></label>
   <button type="button" disabled={!create||editor.scenes.some(s=>s.name===sceneName.trim())} onClick={()=>{if(create) void command(create);}}>Szene erstellen</button>
  </fieldset>
  <fieldset className="obs-layout-options" disabled={disabled||!editor.scenes.length}>
   <legend>Text-Overlay hinzufügen oder ändern</legend>
   <p>Nur in einer hier erstellten Szene. Gib einen vorhandenen Overlay-Namen ein, um dessen Text zu ändern.</p>
   <label>Eigene Szene <select value={scene?selected:''} onChange={e=>{setSelected(e.target.value);setOverlayName('');setOverlayText('');}}>
    <option value="">Auswählen…</option>
    {editor.scenes.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
   </select></label>
   <label>Overlay-Name <input value={overlayName} maxLength={32} list={choicesId} onChange={e=>setOverlayName(e.target.value)}/></label>
   <datalist id={choicesId}>{scene?.overlays.map(name=><option key={name} value={name}/>)}</datalist>
   <label>Neuer Text <input value={overlayText} maxLength={96} onChange={e=>setOverlayText(e.target.value)}/></label>
   <button type="button" disabled={!edit} onClick={()=>{if(edit) void command(edit);}}>{scene?.overlays.includes(overlayName.trim())?'Text ändern':'Overlay erstellen'}</button>
  </fieldset>
 </>;
}
