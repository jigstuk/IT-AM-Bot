import React,{useState} from 'react';
import {EventItem,api,Act,tg,dateLabel,moscowDate,go} from './api';
import {EventRow,SignUp,Poster,Modal} from './ui';
type Props={events:EventItem[];token:string;act:Act};
export function Today({events,token,act}:Props){
 const days=[moscowDate(),moscowDate(1)];
 const upcoming=events.filter(e=>days.includes(e.date));
 return <><div className="intro">
   <h1>Ближайшие<br/>события<span>.</span></h1>
   <svg className="art" viewBox="0 0 360 200" aria-hidden="true">
     {Array.from({length:32},(_,i)=>
       <ellipse key={i} cx="185" cy="100" rx={160-i*2} ry={37+i*1.6}
         transform={`rotate(${i*3-47} 185 100)`} opacity={0.3+i/48}/>
     )}
   </svg>
 </div>
 {days.map((day,i)=>{const items=upcoming.filter(e=>e.date===day);return <section key={day}><div className="sectionHead"><h2>{i?'Завтра':new Intl.DateTimeFormat('ru',{weekday:'long'}).format(new Date(day+'T12:00:00'))}</h2><small>{dateLabel(day)} · {items.length} соб.</small></div>{items.length?items.map(e=><EventRow key={e.id} {...{e,token,act}}/>):<p>На этот день событий пока нет.</p>}</section>})}<button className="outline" onClick={()=>go('events')}>Вся афиша ↗</button></>
}
export function Agenda({events}:{events:EventItem[]}){
 const [q,Q]=useState(''),[filter,F]=useState(0);
 const list=events.filter(e=>e.title.toLocaleLowerCase('ru').includes(q.trim().toLocaleLowerCase('ru'))&&[true,!e.requiresRegistration,e.requiresRegistration,e.registered||e.checkedIn][filter]);
 return <><p className="eyebrow"><i/> Афиша</p><h1>Мероприятия<span>.</span></h1><input className="search" aria-label="Поиск по названию" placeholder="Поиск по названию" value={q} onChange={e=>Q(e.target.value)}/><div className="tabs">{['Все','Без регистрации','По заявке','Мои планы'].map((v,i)=><button aria-pressed={i===filter} key={v} onClick={()=>F(i)}>{v}</button>)}</div><div className="grid">{list.map((e,i)=><article key={e.id}><Poster e={e} index={i}/><p><b>{dateLabel(e.date)}</b> · {e.time}</p><small>{e.location}{e.checkedIn?' · Вы отмечены':e.registered?' · Вы записаны':''}</small></article>)}</div>{!list.length&&<p>По вашему запросу событий нет.</p>}</>
}
export function Detail({e,token,act}:{e:EventItem;token:string;act:Act}){
 const [open,O]=useState(false),[code,C]=useState('');
 const submit=(body:unknown)=>act(async()=>{await api('/events/'+e.id+'/checkin',token,'POST',body);O(false)});
 function scan(){O(true);const app=tg();if(app?.initData && app.isVersionAtLeast?.('6.4') && app.showScanQrPopup){try{app.showScanQrPopup({text:'Наведите камеру на QR-код организатора'},raw=>{try{const payload=JSON.parse(raw);app.closeScanQrPopup?.();void submit({payload});return true}catch{return false}})}catch{/* Ручной ввод доступен в диалоге. */}}}
 return <><button className="link" onClick={()=>go('events')}>← К афише</button><p className="eyebrow"><i/>{e.type}</p><h1>{e.title}<span>.</span></h1><div className="facts">{[['Дата',dateLabel(e.date)],['Начало',e.time+' МСК'],['Место',e.location]].map(([k,v])=><div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div><section><h2>О событии</h2><p>{e.description}</p></section>{!!e.speakers.length&&<section><h2>Спикеры</h2><p>{e.speakers.join(', ')}</p></section>}<SignUp {...{e,token,act}}/>{!e.checkedIn&&(e.registered||!e.requiresRegistration)&&<button className="solid" onClick={scan}>Отметиться по QR</button>}{open&&<Modal title="Отметиться" close={()=>O(false)}><form onSubmit={ev=>{ev.preventDefault();void submit({code})}}><label>Шестизначный код с экрана организатора<input data-initial-focus inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={ev=>C(ev.target.value)}/></label><button className="solid">Подтвердить</button></form></Modal>}</>
}
