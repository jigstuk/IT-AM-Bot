import React,{useEffect,useState} from 'react';
import {Act,Course,User,api,dateLabel,go} from './api';
import {AccessPanel} from './Access';
import {ProfileStats} from './ProfileStats';
import {Modal} from './ui';
import {Workspace,RoomPreview} from './Room';
import {Card,Portfolio,ShelfProject} from './GithubPortfolio';
type Track={title:string;artist:string;url:string};
export type ProfileData={user:User;soundtrack:Track|null;visits:{eventId:number;reward:number;title:string;date:string;location:string}[];achievements:{id:number;title:string;status:'submitted'|'approved'|'rejected';comment:string;reward:number}[]};

function Soundtrack({track,token,act,owner}:{owner:boolean;track:Track|null;token:string;act:Act}){
 const [editing,setEditing]=useState(false);
 return <section className="soundtrack" aria-label="Мой саундтрек">
   <div className="duelHead">
     <h2>Мой саундтрек</h2>
     {owner && <button className="link" onClick={()=>setEditing(true)}>{track?'Изменить':'Добавить песню'}</button>}
   </div>
   {track?<div className="trackInfo">
     <b>{track.title}</b><span>{track.artist}</span>
     {track.url && <a className="link" href={track.url} target="_blank" rel="noopener noreferrer">Открыть трек ↗</a>}
   </div>:<small>{owner?'Под какую песню вы пишете код?':'Песня пока не выбрана'}</small>}
   {editing && <Modal title="Мой саундтрек" close={()=>setEditing(false)}>
     <form onSubmit={event=>{
       event.preventDefault();
       const body=Object.fromEntries(new FormData(event.currentTarget));
       void act(async()=>{
         await api('/profile/soundtrack',token,'PUT',body);
         setEditing(false);
       });
     }}>
       <label>Название песни<input name="title" defaultValue={track?.title} data-initial-focus required pattern=".*\S.*" maxLength={150}/></label>
       <label>Исполнитель<input name="artist" defaultValue={track?.artist} required pattern=".*\S.*" maxLength={150}/></label>
       <label>Ссылка (необязательно)<input name="url" type="url" placeholder="https://" defaultValue={track?.url} maxLength={2048}/></label>
       <button className="solid">Сохранить</button>
     </form>
   </Modal>}
 </section>;
}
type Person=Pick<User,'id'|'publicId'|'name'|'role'>;
function People({token,viewer}:{token:string;viewer:number}){
 const [people,setPeople]=useState<Person[]>();
 const [query,setQuery]=useState('');
 const [error,setError]=useState('');
 const [retry,setRetry]=useState(0);
 useEffect(()=>{
   let active=true;
   api<Person[]>('/people',token).then(rows=>{if(active)setPeople(rows)})
     .catch(e=>{if(active)setError(e.message)});
   return ()=>{active=false};
 },[token,retry]);
 const term=query.trim().toLowerCase();
 const results=people?.filter(p=>term.startsWith('am-')
   ?p.publicId.toLowerCase()===term
   :p.name.toLowerCase().includes(term));
 return <>
   <label className="peopleSearch">Поиск по имени или ID
     <input type="search" autoCapitalize="none" spellCheck={false} autoComplete="off"
       value={query} onChange={event=>setQuery(event.target.value)} placeholder="Анна или AM-7K2P9"/>
   </label>
   {error?<p role="alert">{error} <button className="link" onClick={()=>{setError('');setRetry(n=>n+1)}}>Повторить</button></p>:
     !results?<p role="status">Загружаем список…</p>:
     !results.length?<p role="status">{term?'Никого не нашли. Проверьте имя или введите ID целиком.':'Список пока пуст.'}</p>:
     results.map(p=><button key={p.id} className="person personLink" onClick={()=>go(p.id===viewer?'profile':'profile/'+p.id)}>
       <b className="avatar">{p.name[0]}</b>
       <span><b>{p.name} ↗</b><small>{p.role==='mentor'?'Ментор':p.role==='organizer'?'Организатор':'Студент'} · {p.publicId}</small></span>
     </button>)}
 </>;
}

export function Community({courses,mentors,token,act,profile,peopleTab}:{peopleTab:boolean;profile:ProfileData;courses:Course[];mentors:{name:string}[];token:string;act:Act}){
 const [tab,T]=useState(peopleTab?2:0);
 return <><p className="eyebrow"><i/> Возможности</p><h1>Найдите своё в IT<span>.</span></h1>
 {profile.user.role==='student' && <button className="battleCard" onClick={()=>go('battle')}>
   <span><small>Демо · 1 vs 1</small><b>Code Battle</b></span><span aria-hidden="true">↗</span>
 </button>}
 <div className="tabs">{['Витрина','Менторы','Люди','Рейтинг'].map((v,i)=><button key={v} aria-pressed={i===tab} onClick={()=>{if(i===3)go('ranking/overall');else if(i===2 && !peopleTab)go('people');else T(i)}}>{v}</button>)}</div>
 {tab===0?<div className="courses">{courses.map(c=><article key={c.id}><small>{c.kind==='club'?'Клуб':'Курс'}</small><h2>{c.title}</h2><p>{c.description}</p><p className="meta">{c.mentor} · {c.schedule}</p>{profile.user.role!=='mentor' && <button className="outline" disabled={c.enrolled} onClick={()=>act(async()=>{await api('/courses/'+c.id+'/enrollment',token,'PUT')})}>{c.completedAt?'✓ Курс завершён':c.enrolled?'✓ Вы записаны':c.kind==='club'?'Вступить в клуб':'Записаться на курс'}</button>}{c.kind==='course'&&profile.user.role==='student'&&(c.reward?<p className="success">+{c.reward} коинов · <button className="link" onClick={()=>go('room')}>Кубок в комнате ↗</button></p>:!c.completedAt&&<p><small>За подтверждение ментора — 150 коинов и кубок</small></p>)}</article>)}{!courses.length&&<p>Витрина пока пуста.</p>}</div>:tab===2?<People token={token} viewer={profile.user.id}/>:<div>
   {mentors.map(p=><article className="person" key={p.name}><b className="avatar">{p.name[0]}</b>
     <div><h3>{p.name}</h3><small>{courses.filter(c=>c.mentor===p.name).map(c=>c.title).join(' · ')}</small></div>
   </article>)}
   {!mentors.length&&<p>Список пока пуст.</p>}
 </div>}</>
}

function PublicId({value}:{value:string}){
 const [state,setState]=useState<'ready'|'copied'|'manual'>('ready');
 useEffect(()=>{
   if(state!=='copied')return;
   const timer=setTimeout(()=>setState('ready'),2200);
   return ()=>clearTimeout(timer);
 },[state]);
 async function copy(){
   try{
     await navigator.clipboard.writeText(value);
     setState('copied');
   }catch{
     setState('manual');
   }
 }
 return <div className="publicId">
   <code>{value}</code>
   <button className="link" onClick={copy} aria-live="polite">{state==='copied'?'ID скопирован':'Скопировать ID'}</button>
   {state==='manual' && <small role="status">Выделите ID и скопируйте вручную.</small>}
 </div>;
}

type Connections={followers:number;following:number;subscribed:boolean};
type PublicProfile={
 approvedTitles:string[];
 user:User;soundtrack:Track|null;room:RoomPreview;connections:Connections;
 portfolio:Portfolio|null;project:ShelfProject|null;
};
type ListKind='followers'|'following';
const labels={followers:'Подписчики',following:'Подписки'};

function SocialHeader({user,owner,token,initial,edit}:{user:User;owner:boolean;token:string;initial:Connections;edit:()=>void}){
 const [counts,setCounts]=useState(initial);
 const [list,setList]=useState<ListKind>();
 const [people,setPeople]=useState<Pick<User,'id'|'name'>[]>([]);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 async function action(kind?:ListKind){
   if(busy)return;
   setBusy(true);setError('');
   try{
     if(kind){
       const rows=await api<Pick<User,'id'|'name'>[]>('/profile/connections/'+kind,token);
       setPeople(rows);
       setCounts(prev=>({...prev,[kind]:rows.length}));
       setList(kind);
     }else{
       setCounts(await api<Connections>('/people/'+user.id+'/follow',token,counts.subscribed?'DELETE':'PUT'));
     }
   }catch(e){setError(e instanceof Error?e.message:'Не удалось загрузить подписки')}
   finally{setBusy(false)}
 }
 useEffect(()=>{
   let active=true;
   const refresh=async()=>{
     try{
       const data=await api<PublicProfile>('/people/'+user.id,token);
       if(active)setCounts(data.connections);
     }catch{ /* Сохраняем последние доступные счётчики. */ }
   };
   if(!busy)window.addEventListener('focus',refresh);
   return ()=>{active=false;window.removeEventListener('focus',refresh)};
 },[busy,user.id,token]);
 return <>
   <div className="person profileHead">
     <b className="avatar big">{user.name[0]}</b>
     <div className="profileIdentity">
       <h1 className="name">{user.name}</h1>
       <div className="profileMeta">
         {owner?<button className="link" onClick={edit}>{user.group||'Указать группу'} ↗</button>:
           user.group && <small>{user.group}</small>}
         {(Object.keys(labels) as ListKind[]).map(kind=>owner?
           <button className="counter" key={kind} disabled={busy} onClick={()=>action(kind)}>{labels[kind]} <b>{counts[kind]}</b></button>:
           <span className="counter" key={kind}>{labels[kind]} <b>{counts[kind]}</b></span>)}
       </div>
       <PublicId value={user.publicId}/>
     </div>
     {!owner && <button className={counts.subscribed?'outline':'solid'} aria-pressed={counts.subscribed}
        disabled={busy} onClick={()=>action()}>{counts.subscribed?'Вы подписаны':'Подписаться'}</button>}
   </div>
   {error && <p role="alert">{error}</p>}
   {list && <Modal title={labels[list]} close={()=>setList(undefined)}>
     {people.length?people.map(person=><button className="person followRow" key={person.id}
       onClick={()=>go('profile/'+person.id)}><b className="avatar">{person.name[0]}</b>{person.name} ↗</button>):
       <p>{list==='followers'?'Пока нет подписчиков.':'Вы пока ни на кого не подписаны.'}</p>}
   </Modal>}
 </>;
}

export function Profile({profile,token,act,target,back}:{back?:string;profile:ProfileData;token:string;act:Act;target:number}){
 const [form,F]=useState<'achievement'|'group'|null>(null);
 const [data,setData]=useState<PublicProfile>();
 const [portfolioOpen,setPortfolioOpen]=useState(false);
 const [error,setError]=useState('');
 const [retry,setRetry]=useState(0);
 const owner=target===profile.user.id;
 useEffect(()=>{
   let active=true;
   api<PublicProfile>('/people/'+target,token).then(result=>{if(active)setData(result)})
     .catch(e=>{if(active)setError(e.message)});
   return ()=>{active=false};
 },[target,token,retry]);
 if(error)return <p role="alert">{error} <button className="link" onClick={()=>{setError('');setRetry(retry+1)}}>Повторить</button></p>;
 if(!data)return <p role="status">Загружаем профиль…</p>;
 const user=owner?profile.user:data.user;
 const student=user.role==='student';
 const room=<Workspace {...data.room}/>;
 return <>
 <p className="eyebrow"><i/> {owner?'Профиль':<button className="link" onClick={()=>go(back||'people')}>{back?'← Рейтинг':'← Люди'}</button>}</p>
 <SocialHeader user={user} owner={owner} token={token} initial={data.connections} edit={()=>F('group')}/>
 <Soundtrack track={owner?profile.soundtrack:data.soundtrack} owner={owner} token={token} act={act}/>
 {owner&&profile.achievements.length>0&&<section aria-label="Мои достижения">
   <div className="duelHead"><h2>Мои достижения</h2>
     <button className="link" onClick={()=>act(async()=>{})}>Обновить статус</button>
   </div>
   {profile.achievements.map(a=><article className="accessBox" key={a.id}>
     <b>{a.title}</b>
     <strong className={a.status==='approved'?'success':''}>{a.status==='approved'?'✓ Подтверждено · +'+a.reward+' коинов':a.status==='rejected'?'Отклонено':'На рассмотрении'}</strong>
     {a.comment&&<p>Комментарий администратора — {a.comment}</p>}
     {a.status==='rejected'&&user.role!=='mentor'&&<button className="link" onClick={()=>F('achievement')}>Подать заново</button>}
   </article>)}
 </section>}
 {!owner&&data.approvedTitles.length>0&&<section><h2>Достижения</h2>
   {data.approvedTitles.map((title,i)=><div className="accessBox" key={i}><b>✓ {title}</b></div>)}
 </section>}
 {owner && student?<button className="profileRoom" aria-label="Моя комната · Открыть редактор" onClick={()=>go('room')}>{room}</button>:
    <div className="profileRoom">{room}</div>}
 {(student||!owner) && <button className="battleCard roomEntry" onClick={()=>owner?go('github'):setPortfolioOpen(true)}>
   <span><small>Публичные проекты</small><b>GitHub-портфолио</b></span><span aria-hidden="true">↗</span>
 </button>}
 {portfolioOpen && <Modal title="GitHub-портфолио" close={()=>setPortfolioOpen(false)}>
   {data.portfolio && <Card profile={data.portfolio} shelf={data.project}/>}
   {data.project?.profileId===0 && <Card profile={{id:0,login:data.project.login,name:null,bio:null,repos:[data.project]}} shelf={data.project}/>}
   {!data.portfolio && !data.project && <p>Публичных проектов пока нет.</p>}
 </Modal>}
 {student && <ProfileStats key={owner?profile.achievements.map(a=>a.status).join():target} user={user} token={token} visitor={!owner}/>}
 {owner && user.role==='mentor' && <ProfileStats user={user} token={token}/>}
 {owner && <AccessPanel {...{user,token,act}}/>}
 {owner && user.role!=='mentor' && <> <section className="credit"><h2>Перезачёт предметов</h2><button className="light" onClick={()=>F('achievement')}>Подать достижение ↗</button></section><section><h2>Посещения мероприятий</h2>{profile.visits.length?profile.visits.map(v=><p key={v.eventId}><button className="titleLink" onClick={()=>go('event/'+v.eventId)}>{v.title} ↗</button><br/><small>{dateLabel(v.date)} · {v.location}{v.reward>0?' · +'+v.reward+' коинов':''}</small></p>):<p>Здесь появятся события, на которых вы отметились.</p>}</section>{form&&<Modal title={form==='group'?'Учебная группа':'Подать достижение'} close={()=>F(null)}><form onSubmit={ev=>{ev.preventDefault();const body=Object.fromEntries(new FormData(ev.currentTarget));void act(async()=>{await api(form==='group'?'/profile':'/profile/achievements',token,form==='group'?'PATCH':'POST',body);F(null)})}}>{form==='group'?<label>Группа<input name="group" defaultValue={profile.user.group} required maxLength={64}/></label>:<><small>После одобрения название увидят гости профиля, а вы получите 75 коинов. Подтверждение доступно только вам и проверяющим.</small><label>Название достижения<input required name="title" maxLength={200}/></label><label>Подтверждение или ссылка<textarea required name="evidence" maxLength={2000}/></label></>}<button className="solid">Сохранить</button></form></Modal>}</>}</>
}
