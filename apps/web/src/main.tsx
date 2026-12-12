import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {createPortal} from 'react-dom';
import {api,Session,EventItem,Course,go,tg,jury,localDemo,Act,moscowDate,dateLabel} from './api';
import {GithubPortfolio} from './GithubPortfolio';
import {Room} from './Room';
import {BattleNotice} from './Challenge';
import {Battle} from './Battle';
import {Today,Agenda,Detail} from './Events';
import {Community,Profile,ProfileData} from './Community';
import {Admin} from './Access';
import {Leaderboard} from './Leaderboard';
import {Organizer} from './Organizer';
import styles from './App.module.css';

const nav=[
 ['today','Ближайшие события','M3 10 12 3l9 7v10H15v-7H9v7H3Z'],
 ['events','Афиша','M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M7 3v4m10-4v4M3 10h18'],
 ['community','Возможности','M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM16 8l-2 6-6 2 2-6Z'],
 ['profile','Профиль','M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21a8 7 0 0 1 16 0']
];
function route(){
 const fragment=location.hash.slice(1);
 // Telegram передаёт параметры запуска в том же фрагменте, что и навигация.
 if(!fragment.startsWith('/') && [...new URLSearchParams(fragment).keys()].some(key=>key.startsWith('tgWebApp'))) return 'today';
 return fragment.replace(/^\//,'')||'today';
}
async function loadData(token:string){
 const [events,courses,mentors,profile]=await Promise.all([
 api<EventItem[]>('/events',token),api<Course[]>('/courses',token),api<{name:string}[]>('/mentors',token),api<ProfileData>('/profile',token)]);
 return {events,courses,mentors,profile};
}
type DemoRole='admin'|'student'|'organizer'|'opponent'|'mentorPython'|'mentorUX';
function initialPlayer():DemoRole {
  const player=localDemo() ? sessionStorage.getItem('player') : null;
  if (player==='admin'||player==='mentorPython'||player==='mentorUX'||player==='opponent'||player==='organizer') return player;
  return 'student';
}
function App(){
 const [page,P]=useState(route),[session,U]=useState<Session|null>(null),[data,D]=useState<Awaited<ReturnType<typeof loadData>>|null>(null),[error,E]=useState(''),[busy,B]=useState(false);
 const lock=useRef(false),seq=useRef(0);
 const [loading,setLoading]=useState(true);
 const demoRole=useRef<DemoRole>(initialPlayer());
 async function login(role=demoRole.current){
 const n=++seq.current;demoRole.current=role;setLoading(true);U(null);D(null);E('');
 try{const initData=tg()?.initData;if(!initData&&!localDemo())throw Error('Для входа откройте приложение из Telegram.');
 const s=await api<Session>(initData?'/auth/telegram':'/auth/demo','','POST',initData?{initData}:{role});
 const d=await loadData(s.token);if(n===seq.current){if(localDemo())sessionStorage.setItem('player',role);U(s);D(d)}
 }catch(e){if(n===seq.current)E(e instanceof DOMException&&e.name==='TimeoutError'?'Сервер не ответил вовремя. Повторите вход.':e instanceof Error?e.message:'Ошибка входа')}
 finally{if(n===seq.current)setLoading(false)}
 }
 useEffect(()=>{tg()?.ready();tg()?.expand();void login();const change=()=>{P(route());E('');window.scrollTo(0,0)};window.addEventListener('hashchange',change);return()=>window.removeEventListener('hashchange',change)},[]);
 const board=/^ranking\/(overall|wins|visits|courses)(?:\/profile\/(\d+))?$/.exec(page);
 const boardPath=board?'ranking/'+board[1]:'';
 useEffect(()=>{const back=tg()?.BackButton;if(!back||!tg()?.initData)return;const click=()=>go(board?board[2]?boardPath:'community':page.startsWith('profile/')?'people':page==='people'?'community':page==='admin'||page==='github'||page==='room'?'profile':page==='battle'?'community':page.startsWith('event/')?'events':'today');if(page==='today')back.hide();else back.show();back.onClick(click);return()=>back.offClick(click)},[page]);
 const act:Act=async task=>{if(lock.current||!session)return;lock.current=true;B(true);E('');try{await task();D(await loadData(session.token))}catch(e){E(e instanceof Error?e.message:'Ошибка запроса')}finally{lock.current=false;B(false)}};
 function changeDemo(role:DemoRole) {
   go(role==='organizer'?'organizer':role==='student'?'today':'profile');
   void login(role);
 }
 async function resetVisit(){
   if(!window.confirm('Начать заново? Все изменения в этой демосессии будут удалены.'))return;
   try{await api('/visit','','DELETE')}catch{ /* Старая сессия истечёт автоматически. */ }
   sessionStorage.removeItem('jury-visit');
   sessionStorage.removeItem('player');
   location.replace(location.pathname+location.search+'#/today');
   location.reload();
 }
 const active=board||page==='people'||page.startsWith('profile/')?'community':page==='admin'||page==='room'||page==='github'?'profile':page==='battle'?'community':page.startsWith('event/')?'events':page;
 const user=data?.profile.user;
 const admin=user?.access==='owner'||user?.access==='admin';
 const manage=admin||user?.access==='organizer';
 const links=manage?[...nav,['organizer','Управление','M4 20V10m8 10V4m8 16v-7']]:nav;
 const showNav=()=>links.map(([key,label,icon])=><button key={key} aria-current={active===key?'page':undefined} onClick={()=>go(key)}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={icon}/></svg><span>{label}</span></button>);
 const item=data?.events.find(e=>page==='event/'+e.id);
 const alert=error&&<div className="alert" role="alert">{error}<button onClick={()=>E('')} aria-label="Закрыть сообщение">×</button></div>;
 return <div className={styles.shell}><aside><a className="brand" href="#/today"><b className="brandMark">↗</b>IT AM<span>.Bot</span></a><nav>{showNav()}</nav><div className="sideFoot"><b>IT at MISIS</b><small>Студенческое сообщество</small></div></aside><main><header><a href="#/today" className="mobileBrand">IT AM<span>.Bot</span></a><span className="desktopLabel">IT at MISIS <span className="slash">/</span> {links.find(v=>v[0]===active)?.[1]||'Каталог'}</span><small>{dateLabel(moscowDate())}</small></header>
 {alert&&createPortal(alert,document.querySelector('dialog[open]')||document.body)}
 {!data||!session?<section><h1>IT AM.Bot</h1>{loading?<p role="status">Загружаем каталог…</p>:<button className="outline" onClick={()=>login()}>Повторить вход</button>}</section>:<div aria-busy={busy}>
 {page!=='battle'&&session.user.role==='student'&&<BattleNotice key={session.user.id} token={session.token}/>}
 {jury&&<details className="jury" key={page+demoRole.current}>
   <summary>Демо · {session.user.name} <span>Роли и разделы</span></summary>
   <p>Только тестовые данные. У Анны 300 стартовых коинов. Через 30 минут без запросов к серверу сессия завершится.</p>
   <div className="buttons">{([['student','Студент'],['organizer','Организатор'],['admin','Администратор'],['mentorPython','Ментор Python'],['mentorUX','Ментор UX']] as const).map(([id,label])=>
     <button className="outline" key={id} disabled={busy||demoRole.current===id} onClick={()=>changeDemo(id)}>{label}</button>)}</div>
   {session.user.role==='student'&&<div className="buttons">
     <button className="solid" onClick={()=>go('battle')}>Code Battle</button>
     <button className="solid" onClick={()=>go('room')}>Комната</button>
     <button className="solid" onClick={()=>go('github')}>GitHub</button>
   </div>}
   <button className="link" disabled={busy} onClick={resetVisit}>Начать заново</button>
 </details>}
 {page==='admin'&&admin?<Admin user={data.profile.user} token={session.token} act={act}/>:page==='github' && session.user.role==='student'?<GithubPortfolio token={session.token}/>:page==='room' && session.user.role==='student'?<Room track={data.profile.soundtrack} act={act} token={session.token} name={session.user.name}/>:page==='battle' && session.user.role==='student'?<Battle session={session} switchPlayer={()=>void login(demoRole.current==='student'?'opponent':'student')}/>:page==='today'?<Today {...{events:data.events,token:session.token,act}}/>:page==='events'?<Agenda events={data.events}/>:board?.[2]?<Profile key={page} back={boardPath} target={Number(board[2])} profile={data.profile} token={session.token} act={act}/>:board?<Leaderboard key={page} category={board[1]} token={session.token}/>:(page==='community'||page==='people')?<Community key={page} peopleTab={page==='people'} {...data} token={session.token} act={act}/>:(page==='profile'||/^profile\/\d+$/.test(page))?<Profile key={page} target={page==='profile'?session.user.id:Number(page.slice(8))} profile={data.profile} token={session.token} act={act}/>:page==='organizer'&&manage?<Organizer admin={admin} events={data.events.filter(e=>admin||e.organizerId===session.user.id)} token={session.token} act={act}/>:item?<Detail key={item.id} e={item} token={session.token} act={act}/>:<p>Страница недоступна. <a href="#/today">На главную</a></p>}
 {!jury && localDemo() && <footer>
   <small>Деморежим · {session.user.name}</small>
   <div className="demoControls">
     {demoRole.current!=='admin' && <button className="link" disabled={busy} onClick={()=>changeDemo('admin')}>Войти как администратор ↗</button>}
     {demoRole.current!=='student' && <button className="link" disabled={busy} onClick={()=>changeDemo('student')}>Войти как студент ↗</button>}
     {session.user.role!=='organizer' && <button className="link" disabled={busy} onClick={()=>changeDemo('organizer')}>Войти как организатор ↗</button>}
     <label>Ментор
       <select disabled={busy} value={session.user.role==='mentor'?demoRole.current:''}
         onChange={event=>changeDemo(event.target.value as DemoRole)}>
         <option disabled value="">Выбрать</option>
         <option value="mentorPython">Анна Петрова</option>
         <option value="mentorUX">Мария Ли</option>
       </select>
     </label>
   </div>
 </footer>}</div>}</main><nav className="mobileNav">{showNav()}</nav></div>
}
createRoot(document.getElementById('root')!).render(<App/>);
