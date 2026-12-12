import React,{useEffect,useState} from 'react';
import {api,go} from './api';

export const levelNames={easy:'Лёгкий',medium:'Средний',hard:'Сложный'};
export function useLevel(){
  const [level,setLevel]=useState(()=>sessionStorage.getItem('battle-level')||'random');
  return [level,(next:string)=>{sessionStorage.setItem('battle-level',next);setLevel(next)}] as const;
}
export function LevelPicker({value,choose,disabled}:{value:string;choose:(level:string)=>void;disabled:boolean}){
  return <label className="duelLevel">Уровень
    <select value={value} onChange={e=>choose(e.target.value)} disabled={disabled}>
      <option value="random">Случайный</option>
      {Object.entries(levelNames).map(([id,label])=><option key={id} value={id}>{label}</option>)}
    </select>
  </label>
}

type Notice={name:string;incoming:boolean;playing:boolean};

export function BattleNotice({token}:{token:string}){
  const [notice,setNotice]=useState<Notice|null>(null);
  useEffect(()=>{
    let live=true;
    let timer:number;
    async function check(){
      if(!document.hidden){
        try{
          const next=await api<Notice|null>('/battle/active',token);
          if(live)setNotice(next);
        }catch{if(live)setNotice(null)}
      }
      if(live)timer=window.setTimeout(check,4000);
    }
    void check();
    return ()=>{live=false;clearTimeout(timer)};
  },[token]);
  if(!notice)return null;
  return <button className="duelNotice" onClick={()=>go('battle')}>
    <small>Code Battle · 1 vs 1 ↗</small>
    <b>{notice.playing?'Вернуться к дуэли':notice.incoming?'Вызов на дуэль':'Ожидаем ответа'} · {notice.name}</b>
  </button>
}

export function Challenge({token,target}:{token:string;target:number}){
  const [level,choose]=useLevel();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function invite(){
    if(busy)return;
    setBusy(true);setError('');
    try{
      const current=await api<{battle?:{state:string;id:number};other:{id:number}}>('/battle',token);
      if(!['pending','playing'].includes(current.battle?.state||'')){
        await api('/battle',token,'POST',{action:'invite',previous:current.battle?.id??0,target,level});
      }else if(current.other.id!==target){
        throw Error('У вас уже есть дуэль. Завершите её в Code Battle.');
      }
      go('battle');
    }catch(e){setError(e instanceof Error?e.message:'Не удалось отправить вызов')}
    finally{setBusy(false)}
  }
  return <div className="challenge">
    <LevelPicker value={level} choose={choose} disabled={busy}/>
    <button className="solid" disabled={busy} onClick={invite}>Вызвать на дуэль</button>
    <small>Code Battle · 60 секунд · 100 коинов за победу</small>
    {error&&<p role="alert">{error}</p>}
  </div>
}
