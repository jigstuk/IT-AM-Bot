import React, {useEffect, useRef, useState} from 'react';
import {api, go, localDemo, Session, User} from './api';

import {LevelPicker,levelNames,useLevel} from './Challenge';

type Match = {
  level:keyof typeof levelNames;
  id:number;
  deadline:number;
  opponent:number;
  winner:number|null;
  state:'pending'|'playing'|'expired'|'finished';
};
type Snapshot = {
  practice:boolean;
  battle?:Match;
  other:Pick<User,'id'|'name'>;
  task?:string;
  submitted:boolean;
  otherSubmitted:boolean;
  remaining:number;
  balance:number;
  reward:number;
};

export function Battle({session,switchPlayer}:{session:Session;switchPlayer:()=>void}) {
  const [level,choose]=useLevel();
  const [data,setData]=useState<Snapshot>();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [seconds,setSeconds]=useState(0);
  const deadline=useRef(0);
  const sequence=useRef(0);
  const sending=useRef(false);
  const match=data?.battle;
  const playing=match?.state==='playing';
  const timed=playing||match?.state==='pending';
  const user=session.user;

  async function refresh(command?:object) {
    const request=++sequence.current;
    try {
      const result=await api<Snapshot>('/battle',session.token,command?'POST':'GET',command);
      if (request!==sequence.current) return;
      deadline.current=Date.now()+result.remaining;
      setSeconds(Math.ceil(result.remaining/1000));
      setData(result);
      setError('');
    } catch (e) {
      if (request===sequence.current) setError(e instanceof Error?e.message:'Ошибка соединения');
    }
  }

  useEffect(()=>{
    let live=true;
    let timer:number;
    async function poll() {
      if (!sending.current) await refresh();
      if (live) timer=window.setTimeout(poll,1500);
    }
    void poll();
    return ()=>{live=false;clearTimeout(timer);sequence.current++};
  },[session.token]);

  useEffect(()=>{
    if (!timed) return;
    const timer=setInterval(()=>setSeconds(Math.max(0,Math.ceil((deadline.current-Date.now())/1000))),200);
    return ()=>clearInterval(timer);
  },[timed]);

  async function send(command:object) {
    if (sending.current) return;
    sending.current=true;
    setBusy(true);
    await refresh(command);
    sending.current=false;
    setBusy(false);
  }

  return <>
    <button className="link" onClick={()=>go('community')}>← Возможности</button>
    <p className="eyebrow"><i/> Дуэль · 1 vs 1</p>
    <h1>Code Battle<span>.</span></h1>
    {error && <p role="alert">{error}</p>}
    {!data && !error && <p>Загружаем дуэль…</p>}
    {data && <div className="arena">
      <div className="duelHead"><b>{user.name}</b><strong>{data.balance} коинов</strong></div>
      <p>{data.practice?'Тренировка · Демосоперник принимает вызов автоматически и даёт заранее заданный неверный ответ.':'Соперник · '+data.other.name}</p>
      {match&&<p className="levelNote">{timed?'Уровень':'Прошлый уровень'} · {levelNames[match.level]}</p>}
      {match?.state==='pending' ?
        <div className="inviteBox">
          <small>Время на ответ · {Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</small>
          {match.opponent===user.id ? <>
            <h2>Вас вызывают на дуэль</h2>
            <p>Одна задача и одна попытка. После принятия у обоих будет 60 секунд. Победа приносит {data.reward} коинов.</p>
            <div className="buttons">
              <button className="solid" disabled={busy||!seconds} onClick={()=>send({action:'accept',id:match.id})}>Принять вызов</button>
              <button className="outline" disabled={busy} onClick={()=>send({action:'decline',id:match.id})}>Отклонить</button>
            </div>
          </>:<>
            <p role="status">Вызов отправлен. Ждём ответа соперника.</p>
            <button className="link" disabled={busy} onClick={()=>send({action:'cancel',id:match.id})}>Отменить вызов</button>
          </>}
        </div>
      : playing && match ? <>
        <div className="duelHead"><h2>Что выведет код?</h2><strong role="timer">{seconds} с</strong></div>
        <pre>{data.task}</pre>
        {data.submitted ? <p role="status">Ответ принят. Ждём второго игрока.</p> :
          <form key={match.id} onSubmit={event=>{
            event.preventDefault();
            const answer=new FormData(event.currentTarget).get('answer');
            void send({action:'answer',id:match.id,answer});
          }}>
            <label>Ваш ответ<input name="answer" required inputMode="numeric" pattern="[0-9]{1,9}" placeholder="Введите число"/></label>
            <button disabled={busy||!seconds} className="solid">Отправить ответ</button>
          </form>}
        {data.otherSubmitted && <small>Соперник уже ответил</small>}
      </> : <>
        {match?.state==='expired' && <p role="status">{match.deadline?'Срок приглашения истёк.':'Приглашение закрыто.'}</p>}
        {match?.state==='finished' && <h2 role="status">{match.winner===user.id ?
          'Победа! +'+data.reward+' коинов' : match.winner ? 'Победитель — '+data.other.name : 'Ничья'}</h2>}
        <p>60 секунд · Одна попытка · {data.reward} коинов за победу</p>
        <p>Побеждает самый быстрый верный ответ. При равном времени или без верных ответов — ничья.</p>
        <LevelPicker value={level} choose={choose} disabled={busy}/>
        <div className="buttons">
          {!localDemo()&&<button className="solid" onClick={()=>go('people')}>Выбрать соперника</button>}
          {!data.practice&&<button className="solid" disabled={busy} onClick={()=>send({action:'invite',level,target:data.other.id,previous:match?.id??0})}>
            {match?'Новая дуэль':'Вызвать на дуэль'}
          </button>}
          {(!localDemo()||data.practice)&&<button className="link" disabled={busy} onClick={()=>send({action:'invite',level,previous:match?.id??0})}>Начать тренировку</button>}
        </div>
      </>}
      {match?.winner===user.id && <button className="link" onClick={()=>go('room')}>Моя комната ↗</button>}
      {localDemo()&&!data.practice && <button className="outline" disabled={busy} onClick={switchPlayer}>Сменить игрока → {data.other.name}</button>}
    </div>}
  </>;
}
