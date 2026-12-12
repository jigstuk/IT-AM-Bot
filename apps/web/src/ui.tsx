import React,{useEffect,useRef} from 'react';
import {EventItem,dateLabel,go,Act,api} from './api';
export function Modal({title,close,children}:{title:string;close:()=>void;children:React.ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const d=ref.current!;d.showModal();d.querySelector<HTMLElement>('[data-initial-focus]')?.focus();return()=>d.close()},[]);
 return <dialog ref={ref} onCancel={e=>{e.preventDefault();close()}}><div className="dialogHead"><h2>{title}</h2><button aria-label="Закрыть" onClick={close}>×</button></div>{children}</dialog>;
}
export function SignUp({e,token,act}:{e:EventItem;token:string;act:Act}){
 const change=(method:string)=>act(async()=>{await api('/events/'+e.id+'/registration',token,method)});
 if(e.checkedIn)return <strong role="status" className="success">✓ Вы отмечены{e.reward>0?' · +'+e.reward+' коинов':''}</strong>;
 if(e.registered)return <div><strong>✓ Вы записаны</strong><br/><button className="link" onClick={()=>change('DELETE')}>Отменить запись</button></div>;
 if(!e.requiresRegistration)return <span className="tag">Свободный вход</span>;
 if(Date.parse(e.date+'T'+e.time+':00+03:00')<=Date.now())return <span className="tag">Запись закрыта</span>;
 return <button className="solid" onClick={()=>change('PUT')}>Записаться ↗</button>;
}
export function EventRow({e,token,act}:{e:EventItem;token:string;act:Act}){
 return <article className="row"><div className="date"><b>{e.date.slice(-2)}</b><small>{dateLabel(e.date).split(' ')[1]}</small></div><div><small>{e.type}</small><h3><button className="titleLink" onClick={()=>go('event/'+e.id)}>{e.title}</button></h3><p className="meta">{e.time} · {e.location}</p></div><div className="rowAction"><SignUp {...{e,token,act}}/></div></article>;
}
export function Poster({e,index}:{e:EventItem;index:number}){return <button className={'poster p'+index%3} onClick={()=>go('event/'+e.id)}><div className="posterTop"><span>IT AM</span><span>↗</span></div><b>{e.title}</b><span className="posterFoot">{e.type}</span></button>}
