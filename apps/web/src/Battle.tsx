import React, {useEffect, useRef, useState} from 'react';
import {api, go, Session, User} from './api';

type Match = {
  id:number;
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
  const [data,setData]=useState<Snapshot>();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [seconds,setSeconds]=useState(0);
  const deadline=useRef(0);
  const sequence=useRef(0);
  const sending=useRef(false);
  const match=data?.battle;
  const playing=match?.state==='playing';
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
    if (!playing) return;
    const timer=setInterval(()=>setSeconds(Math.max(0,Math.ceil((deadline.current-Date.now())/1000))),200);
    return ()=>clearInterval(timer);
  },[playing]);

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
    <p className="eyebrow">Демодуэль · 1 vs 1</p>
    <h1>Code Battle<span>.</span></h1>
    {error && <p role="alert">{error}</p>}
    {!data && !error && <p>Загружаем дуэль…</p>}
    {data && <div className="arena">
      <div className="duelHead"><b>{user.name}</b><strong>{data.balance} коинов</strong></div>
      <p>{data.practice?'Тренировка · Демосоперник принимает вызов автоматически и даёт заранее заданный неверный ответ.':'Соперник · '+data.other.name}</p>
      {match?.state==='pending' ?
        match.opponent===user.id ?
          <button className="solid" disabled={busy} onClick={()=>send({action:'accept',id:match.id})}>Принять вызов</button> :
          <p role="status">Вызов отправлен. Переключитесь на соперника, чтобы принять его.</p>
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
        {match?.state==='expired' && <p>Срок приглашения истёк.</p>}
        {match?.state==='finished' && <h2 role="status">{match.winner===user.id ?
          'Победа! +'+data.reward+' коинов' : match.winner ? 'Победитель — '+data.other.name : 'Ничья'}</h2>}
        <p>60 секунд · Одна попытка · {data.reward} коинов за победу</p>
        <p>Побеждает самый быстрый верный ответ. При равном времени или без верных ответов — ничья.</p>
        <button className="solid" disabled={busy} onClick={()=>send({action:'invite',previous:match?.id??0})}>
          {match?'Новая дуэль':'Вызвать на дуэль'}
        </button>
      </>}
      {match?.winner===user.id && <button className="link" onClick={()=>go('room')}>Моя комната ↗</button>}
      {!data.practice && <button className="outline" disabled={busy} onClick={switchPlayer}>Сменить игрока → {data.other.name}</button>}
    </div>}
  </>;
}
