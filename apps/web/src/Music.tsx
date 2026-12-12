import React,{useState} from 'react';
import {Act,api,jury} from './api';
import {Modal} from './ui';

export type Track={title:string;artist:string;url:string};
type EditorProps={track:Track|null;token:string;act:Act};
export function TrackInfo({track}:{track:Track}){
 return <div className="trackInfo">
     <b>{track.title}</b><span>{track.artist}</span>
     {track.url && <a className="link" href={track.url} target="_blank" rel="noopener noreferrer">Открыть трек ↗</a>}
   </div>;
}
export function TrackEditor({track,token,act,close}:EditorProps & {close:()=>void}){
 return <Modal title="Мой саундтрек" close={close}>
     <form onSubmit={event=>{
       event.preventDefault();
       const body=Object.fromEntries(new FormData(event.currentTarget));
       void act(async()=>{
         await api('/profile/soundtrack',token,'PUT',body);
         close();
       });
     }}>
       <label>Название песни<input name="title" defaultValue={track?.title} data-initial-focus required pattern=".*\S.*" maxLength={150}/></label>
       <label>Исполнитель<input name="artist" defaultValue={track?.artist} required pattern=".*\S.*" maxLength={150}/></label>
       <label>Ссылка (необязательно)<input name="url" type="url" placeholder="https://" defaultValue={track?.url} maxLength={2048}/></label>
       <button className="solid">Сохранить</button>
     </form>
 </Modal>;
}

export function Speaker({track,editor}:{track:Track|null;editor?:Pick<EditorProps,'token'|'act'>}){
 const [mode,setMode]=useState<'closed'|'card'|'edit'>('closed');
 const [failed,setFailed]=useState(false);
 const close=()=>setMode('closed');
 const audio=!jury && track?.url && /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(new URL(track.url).pathname);
 return <>
   <button className="roomSpeaker" aria-label="Музыкальная колонка" title="Музыкальная колонка"
     onClick={()=>{setFailed(false);setMode('card')}}>
     <svg viewBox="0 0 32 34" aria-hidden="true" shapeRendering="crispEdges">
       <path fill="#091127" d="M1 7h30v27H1z"/>
       <path fill="#345486" d="M2 8h28v25H2z"/>
       <path fill="#111934" d="M3 10h26v22H3z"/>
       <path fill="#92dfff" d="M3 8h26v1H3zM6 12h10v1H6z"/>
       <path fill="#60ffdb" d="M24 12h2v2h-2z"/>
       {[10,22].map(x=><g key={x}>
         <circle cx={x} cy="23" r="5" stroke="currentColor" fill="#060b22"/>
         <circle cx={x} cy="23" r="2" fill="currentColor"/>
       </g>)}
       <path fill="currentColor" d="M19 0h8v2h-6v4h-5V3h3z"/>
     </svg>
   </button>
   {mode==='card'&&<Modal title="Музыкальная колонка" close={close}>
     <div className="speakerCard">
       {track?<TrackInfo track={track}/>:<p>Песня пока не выбрана</p>}
       {track&&!track.url&&<small>Ссылка на песню не добавлена</small>}
       {audio&&track&&!failed&&<audio controls preload="none" src={track.url} onError={()=>setFailed(true)}/>}
       {failed&&<small role="status">Не удалось воспроизвести песню. Попробуйте открыть трек по ссылке.</small>}
       {editor&&<button className="outline" onClick={()=>setMode('edit')}>{track?'Изменить':'Добавить песню'}</button>}
     </div>
   </Modal>}
   {mode==='edit'&&editor&&<TrackEditor {...editor} track={track} close={close}/>}
 </>;
}
