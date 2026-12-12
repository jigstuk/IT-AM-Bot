import React,{useEffect,useState} from 'react';
import {api,go,localDemo} from './api';
import styles from './Ranking.module.css';

type Entry={id:number;name:string;score:number;place:number|null};
type Ranking={mine:Entry|null;rows:Entry[]};
const categories=[
  ['overall','Общий','Очки'],['wins','Дуэли','Победы'],
  ['visits','События','Посещения'],['courses','Курсы','Завершено']
];

function useRanking(token:string,category:string,mine=false){
  const [data,setData]=useState<Ranking>();
  const [error,setError]=useState('');
  const [tick,setTick]=useState(0);
  useEffect(()=>{
    let live=true;
    let seq=0;
    async function load(){
      const n=++seq;
      try{
        const result=await api<Ranking>('/ranking?category='+category+(mine?'&mine=1':''),token);
        if(live&&n===seq){setData(result);setError('')}
      }catch(e){if(live&&n===seq)setError(e instanceof Error?e.message:'Рейтинг недоступен')}
    }
    void load();
    window.addEventListener('focus',load);
    return ()=>{live=false;window.removeEventListener('focus',load)};
  },[token,category,mine,tick]);
  return {data,error,refresh:()=>setTick(n=>n+1)};
}

export function MyRanking({token}:{token:string}){
  const {data,error,refresh}=useRanking(token,'overall',true);
  if(error)return <button className="link" onClick={refresh}>Повторить загрузку рейтинга</button>;
  const me=data?.mine;
  if(!me)return null;
  return <button className={styles.personal} onClick={()=>go('ranking/overall')}>
    <span><small>Мой рейтинг · {me.score} очк.</small>
      <b>{me.place?me.place+' место':'Пока без места'}</b></span>
    <span>Таблица лидеров ↗</span>
  </button>
}

export function Leaderboard({token,category}:{token:string;category:string}){
  const {data,error,refresh}=useRanking(token,category);
  const unit=categories.find(c=>c[0]===category)![2];
  const open=(row:Entry)=>go(row.id===data?.mine?.id?'profile':'ranking/'+category+'/profile/'+row.id);
  return <div className={styles.board}>
    <button className="link" onClick={()=>go('community')}>← Возможности</button>
    <p className="eyebrow"><i/>Рейтинг студентов</p>
    <h1>Таблица лидеров<span>.</span></h1>
    <div className="tabs">{categories.map(([id,label])=>
      <button key={id} aria-pressed={category===id} onClick={()=>go('ranking/'+id)}>{label}</button>)}</div>
    <div className="duelHead"><small>{localDemo()?'Демоданные · ':''}За всё время</small>
      <button className="link" onClick={refresh}>Обновить</button></div>
    {error?<p role="alert">{error}</p>:!data?<p role="status">Загружаем рейтинг…</p>:<>
      {data.rows.length>0&&<div className={styles.podium} aria-label="Тройка лидеров">
        {data.rows.slice(0,3).map((r,i)=><button key={r.id} onClick={()=>open(r)}
          style={{order:data.rows.length===3?[2,1,3][i]:i}} data-place={r.place}>
          <span>{r.name[0]}</span><b>{r.name}</b><strong>{r.score}</strong><em>№ {r.place}</em>
        </button>)}
      </div>}
      {data.mine&&<div className={styles.personal}>
        <b>{data.mine.place?'Моё место · № '+data.mine.place:'Пока без места'}</b>
        <span>{unit} · {data.mine.score}</span>
      </div>}
      {category==='overall'&&<details><summary>Как считаются очки?</summary>
        <p>Победа в дуэли +100, посещение чужого события +50, завершённый курс +150, одобренное достижение +75. Учитываются и победы в тренировках. Покупки и стартовые коины на рейтинг не влияют.</p>
        <p>При равных результатах место общее. В тройке показываем до трёх студентов, при равенстве — в порядке создания профилей.</p>
      </details>}
      {!data.rows.length?<p>Пока нет результатов в этой категории.</p>:<>
        <div className={styles.heading}><small>Место · Студент</small><small>{unit}</small></div>
        {data.rows.map(r=><button key={r.id} className={styles.row} onClick={()=>open(r)} aria-current={r.id===data.mine?.id}>
          <span>{r.place}</span><b>{r.name}{r.id===data.mine?.id?' · Вы':''}</b><strong>{r.score}</strong>
        </button>)}
      </>}
    </>}
  </div>
}
