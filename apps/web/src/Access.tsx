import React,{useEffect,useState} from 'react';
import {api,go,User,Act} from './api';
import {Modal} from './ui';

type Level=User['access'];
const names={owner:'Главный администратор',admin:'Администратор',organizer:'Организатор',none:'Без прав управления'};
type Props={user:User;token:string;act:Act};
type RequestStatus={status:null|'pending'|'approved'|'rejected'};

export function AccessPanel({user,token,act}:Props){
  const [form,setForm]=useState(false);
  const [request,setRequest]=useState<RequestStatus>();
  const [error,setError]=useState('');
  useEffect(()=>{
    let live=true;
    if(user.access==='none') api<RequestStatus>('/access/request',token)
      .then(result=>{if(live)setRequest(result)}).catch(e=>{if(live)setError(e.message)});
    return ()=>{live=false};
  },[token,user.access]);
  const admin=user.access==='admin'||user.access==='owner';
  return <section className="accessBox">
    {user.access!=='none'?<>
      <small>{names[user.access]}</small>
      <h2>{admin?'Администрирование':'Мои мероприятия'}</h2>
      <div className="buttons">
        {admin&&<button className="solid" onClick={()=>go('admin')}>Заявки и права ↗</button>}
        <button className="outline" onClick={()=>go('organizer')}>{admin?'Все мероприятия':'Управление'} ↗</button>
      </div>
    </>:<>
      <h2>Организация событий</h2>
      {error&&<p role="alert">{error}</p>}
      {request?.status==='pending'?<p role="status">Заявка на рассмотрении</p>:request&&<>
        {request.status==='rejected'&&<p>Заявка отклонена. Можно подать новую.</p>}
        {request.status==='approved'&&<p>Доступ отозван. Можно подать новую заявку.</p>}
        <button className="solid" onClick={()=>setForm(true)}>Стать организатором</button>
      </>}
      <button className="link" onClick={()=>act(async()=>{setRequest(await api<RequestStatus>('/access/request',token));setError('')})}>Обновить статус</button>
    </>}
    {form&&<Modal title="Стать организатором" close={()=>setForm(false)}>
      <form onSubmit={e=>{
        e.preventDefault();
        const body=Object.fromEntries(new FormData(e.currentTarget));
        void act(async()=>{setRequest(await api<RequestStatus>('/access/request',token,'POST',body));setForm(false)});
      }}>
        <label>Клуб или сообщество<input data-initial-focus name="club" required maxLength={100}/></label>
        <label>Должность<input name="position" required maxLength={100}/></label>
        <label>Какие мероприятия планируете проводить?<textarea name="plans" required maxLength={600}/></label>
        <small>Администратор увидит ваши ответы, имя и публичный ID.</small>
        <button className="solid">Отправить заявку</button>
      </form>
    </Modal>}
  </section>;
}

type Person=Pick<User,'id'|'publicId'|'name'|'access'>;
type Achievement={id:number;name:string;publicId:string;title:string;evidence:string};
type Dashboard={
  courses:{id:number;title:string;name:string|null;publicId:string|null}[];
  achievements:Achievement[];
  users:Person[];
  requests:(Omit<Person,'access'>&{club:string;plans:string;position:string})[];
  totals:{events:number;registrations:number;visits:number};
};
type Action={text:string;person:Pick<Person,'name'|'publicId'>;path:string;body:{level:Level}|{status:string}|{publicId:string}};
export function Admin({user,token,act}:Props){
  const [data,setData]=useState<Dashboard>();
  const [search,setSearch]=useState('');
  const [mentorId,setMentorId]=useState('');
  const [courseId,setCourseId]=useState(0);
  const [assigned,setAssigned]=useState('');
  const [error,setError]=useState('');
  const [refresh,setRefresh]=useState(0);
  const [review,setReview]=useState<{entry:Achievement;approve:boolean}>();
  const [notice,setNotice]=useState('');
  const [action,confirm]=useState<Action>();
  useEffect(()=>{
    let live=true;
    setError('');
    api<Dashboard>('/access/admin',token).then(d=>{if(live)setData(d)})
      .catch(e=>{if(live){setError(e.message);setData(undefined)}});
    return ()=>{live=false};
  },[token,refresh]);
  const term=search.trim().toLowerCase();
  const course=data?.courses.find(c=>c.id===courseId)??data?.courses[0];
  const candidate=data?.users.find(p=>p.publicId===mentorId.trim().toUpperCase());
  return <div className="adminPage">
    <button className="link" onClick={()=>go('profile')}>← Профиль</button>
    <p className="eyebrow"><i/>{names[user.access]}</p>
    <h1>Администрирование<span>.</span></h1>
    <button className="link" onClick={()=>setRefresh(n=>n+1)}>Обновить</button>
    {error&&<p role="alert">{error}</p>}
    {data&&<>
      <div className="facts">
        <div><small>Люди</small><strong>{data.users.length}</strong></div>
        <div><small>События</small><strong>{data.totals.events}</strong></div>
        <div><small>Записи</small><strong>{data.totals.registrations}</strong></div>
        <div><small>Посещения</small><strong>{data.totals.visits}</strong></div>
      </div>
      <button className="outline" onClick={()=>go('organizer')}>Все мероприятия ↗</button>
      {user.access==='owner'&&course&&<section className="accessBox">
        <h2>Ментор курса</h2>
        <label>Курс<select value={course.id} onChange={e=>{setCourseId(Number(e.target.value));setAssigned('');setMentorId('')}}>
          {data.courses.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}
        </select></label>
        <small>{course.name?course.name+' · '+course.publicId:'Ментор пока не назначен'}</small>
        <label>Публичный ID ментора<input placeholder="AM-XXXXX" value={mentorId}
          onChange={e=>{setMentorId(e.target.value);setAssigned('')}}/></label>
        {mentorId.trim()&&<p>{!candidate?'Пользователь не найден':candidate.id===user.id?'Нельзя назначить себя':
          candidate.publicId===course.publicId?'Уже ведёт этот курс':candidate.name}</p>}
        <button className="solid" disabled={!candidate||candidate.id===user.id||candidate.publicId===course.publicId}
          onClick={()=>candidate&&confirm({text:'Назначить ментора на курс «'+course.title+'»',person:candidate,
            path:'/access/courses/'+course.id+'/mentor',body:{publicId:candidate.publicId}})}>
          {course.name?'Заменить ментора':'Назначить ментора'}</button>
        {assigned&&<p role="status" className="success">{assigned}</p>}
      </section>}
      <section><h2>Заявки · {data.requests.length}</h2>
        {!data.requests.length&&<p>Новых заявок нет.</p>}
        {data.requests.map(r=><article className="accessBox" key={r.id}>
          <small>{r.publicId}</small><h3>{r.name}</h3>
          <b>{r.club} · {r.position}</b><p>{r.plans}</p>
          <div className="buttons">{(['approved','rejected'] as const).map(status=>{
            const text=status==='approved'?'Одобрить':'Отклонить';
            return <button key={status} className={status==='approved'?'solid':'outline'}
              onClick={()=>confirm({text,person:r,path:'/access/requests/'+r.id,body:{status}})}>{text}</button>
          })}</div>
        </article>)}
      </section>
      <section className="achievementQueue">
        <h2>Достижения · {data.achievements.length}</h2>
        {notice&&<p role="status" className="success">{notice}</p>}
        {!data.achievements.length&&<p>Нет достижений для проверки.</p>}
        {data.achievements.map(entry=><article className="accessBox" key={entry.id}>
          <small>{entry.name} · {entry.publicId}</small>
          <h3>{entry.title}</h3>
          <p>{entry.evidence}</p>
          <div className="buttons">
            <button className="solid" onClick={()=>setReview({entry,approve:true})}>Одобрить · +75 коинов</button>
            <button className="outline" onClick={()=>setReview({entry,approve:false})}>Отклонить</button>
          </div>
        </article>)}
      </section>
      <section><h2>Права доступа</h2>
        <label>Поиск по имени или ID<input type="search" value={search} onChange={e=>setSearch(e.target.value)}/></label>
        {data.users.filter(p=>p.name.toLowerCase().includes(term)||p.publicId.toLowerCase()===term).map(p=>{
          const editable=p.id!==user.id&&p.access!=='owner'&&(p.access!=='admin'||user.access==='owner');
          const button=(level:Level,text:string)=><button className="outline"
            onClick={()=>confirm({text,person:p,path:'/access/users/'+p.id,body:{level}})}>{text}</button>;
          return <article className="accessBox" key={p.id}>
            <small>{p.publicId} · {names[p.access]}</small><h3>{p.name}</h3>
            {editable&&<div className="buttons">
              {p.access==='none'&&button('organizer','Назначить организатором')}
              {user.access==='owner'&&p.access!=='admin'&&button('admin','Назначить администратором')}
              {p.access!=='none'&&button('none','Отозвать права')}
            </div>}
          </article>
        })}
      </section>
    </>}
    {review&&<Modal title={review.approve?'Одобрить достижение?':'Отклонить достижение?'} close={()=>setReview(undefined)}>
      <p>{review.entry.name} · {review.entry.publicId}</p>
      <b>{review.entry.title}</b>
      <p>{review.approve?'Название появится в профиле. Автор получит 75 коинов.':'Автор увидит причину и сможет отправить заявку заново.'}</p>
      <form onSubmit={event=>{
        event.preventDefault();
        const comment=String(new FormData(event.currentTarget).get('comment')||'');
        void act(async()=>{
          await api('/access/achievements/'+review.entry.id,token,'PUT',{status:review.approve?'approved':'rejected',comment});
          setNotice(review.approve?'Достижение подтверждено. Начислено 75 коинов.':'Заявка отклонена.');
          setReview(undefined);setRefresh(n=>n+1);
        });
      }}>
        <label>{review.approve?'Комментарий автору (необязательно)':'Причина отказа'}
          <textarea data-initial-focus name="comment" maxLength={600} required={!review.approve}/>
        </label>
        <button className="solid">Подтвердить решение</button>
      </form>
    </Modal>}
    {action&&<Modal title={action.text+'?'} close={()=>confirm(undefined)}>
      <p>{action.person.name} · {action.person.publicId}</p>
      {'publicId' in action.body&&<p>Ментор увидит список группы и сможет подтверждать прохождение курса.
        {course?.name&&' '+course.name+' потеряет доступ к этому курсу.'}</p>}
      {'level' in action.body&&action.body.level==='admin'&&<p>Пользователь сможет управлять всеми событиями и выдавать права организатора.</p>}
      <button className="solid" onClick={()=>act(async()=>{
        await api(action.path,token,'status' in action.body?'POST':'PUT',action.body);
        if('publicId' in action.body){setAssigned('Назначение сохранено');setMentorId('')}
        confirm(undefined);setRefresh(n=>n+1);
      })}>Подтвердить</button>
    </Modal>}
  </div>
}
