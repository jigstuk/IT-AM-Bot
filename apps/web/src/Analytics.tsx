import React,{useEffect,useState} from 'react';
import {api,localDemo} from './api';

type Row={id:number;title:string;date:string;registered:number;visits:number;matched:number};
type Report={rows:Row[];groups:{name:string;visits:number}[];people:{visitors:number;returning:number};upcoming:number};
const periods=[['7','7 дней'],['30','30 дней'],['all','Всё время']];
function Bars({name,visits,registered,max}:{name:string;visits:number;registered?:number;max:number}){
  return <div className="barLine">
    <div><span>{name}</span><b>{registered!==undefined?registered+' / ':''}{visits}</b></div>
    {registered!==undefined&&<i style={{width:100*registered/max+'%'}}/>}
    <i style={{width:100*visits/max+'%'}}/>
  </div>
}
export function Analytics({token,admin,select}:{token:string;admin:boolean;select:(id:number)=>void}){
  const [period,choose]=useState('30'),[report,set]=useState<Report>(),[error,fail]=useState(''),[tick,refresh]=useState(0);
  useEffect(()=>{
    let live=true;
    set(undefined);fail('');
    api<Report>('/events/analytics?period='+period,token).then(d=>{if(live)set(d)})
      .catch(e=>{if(live)fail(e.message)});
    return ()=>{live=false};
  },[period,token,tick]);
  return <div className="analytics">
    <div className="tabs">{periods.map(([id,label])=><button key={id} aria-pressed={period===id} onClick={()=>{if(id!==period){set(undefined);choose(id)}}}>{label}</button>)}
      <button className="link" onClick={()=>refresh(tick+1)}>Обновить</button>
    </div>
    <small>{admin?'Все мероприятия':'Мои события'} · {localDemo()?'Демоданные · ':''}МСК</small>
    {error?<p role="alert">{error}</p>:report?<Summary report={report} select={select}/>:<p>Загружаем статистику…</p>}
  </div>
}
function Summary({report,select}:{report:Report;select:(id:number)=>void}){
  const {rows,people,groups,upcoming}=report;
  const dates=new Map<string,{registered:number;visits:number}>();
  let registered=0,visits=0,matched=0,max=1;
  for(const row of rows){
    registered+=row.registered;visits+=row.visits;matched+=row.matched;
    const day=dates.get(row.date)??{registered:0,visits:0};
    day.registered+=row.registered;day.visits+=row.visits;
    max=Math.max(max,day.registered,day.visits);
    dates.set(row.date,day);
  }
  const top=rows.filter(r=>r.visits).sort((a,b)=>b.visits-a.visits).slice(0,5);
  const metrics=[['События',rows.length],['Записи',registered],['Посещения',visits],
    ['Явка',registered?Math.round(matched*100/registered)+'%':'—'],['Уникальные гости',people.visitors],['Пришли повторно',people.returning]];
  return <>
    <div className="metrics">{metrics.map(([label,value])=><div key={label}><small>{label}</small><strong>{value}</strong></div>)}</div>
    <p>Всего предстоящих событий · <b>{upcoming}</b></p>
    {!rows.length?<p>За этот период ещё не было событий.</p>:<>
      <article className="accessBox">
        <h2>Посещаемость по датам</h2>
        <small className="legend">Записались / Пришли</small>
        {[...dates].map(([date,d])=><Bars key={date} name={date.split('-').reverse().join('.')} {...d} max={max}/>)}
      </article>
      <small>Учитываем события с момента начала. Явка — доля записавшихся, которые отметились. Свободный вход без записи увеличивает только число посещений и гостей.</small>
      {top.length>0&&<>
        <article className="accessBox">
          <h2>Топ-5 по посещениям</h2>
          {top.map(r=><button className="rank" key={r.id} onClick={()=>select(r.id)}><span>{r.title} ↗</span><b>{r.visits}</b></button>)}
        </article>
        <article className="accessBox">
          <h2>Посещения по группам</h2>
          {groups.map(g=><Bars key={g.name} name={g.name||'Группа не указана'} visits={g.visits} max={groups[0].visits}/>)}
        </article>
      </>}
    </>}
  </>
}

type Participant={id:number;name:string;group:string;checkedAt:number|null;registeredAt:number|null};
export type Stats={participants:Participant[];registered:number;checkedIn:number;attendanceRate:number|null};
const stamp=(time:number|null)=>time===null?'—':new Date(time*1000).toLocaleString('ru-RU',{timeZone:'Europe/Moscow',dateStyle:'short',timeStyle:'short'});
const status=(p:Participant)=>p.checkedAt!==null?'Отметился':'Записан';
function download(rows:Participant[],id:number){
  const escape=(s:string)=>'"'+(/^[\s\u0000-\u001f]*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"';
  const lines=[['Имя','Группа','Статус','Запись (МСК)','Чекин (МСК)'],...rows.map(p=>[p.name,p.group,status(p),stamp(p.registeredAt),stamp(p.checkedAt)])];
  const file=new Blob(['\uFEFF',lines.map(line=>line.map(escape).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'});
  const a=document.createElement('a');
  a.href=URL.createObjectURL(file);a.download='event-'+id+'.csv';a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
export function Participants({stats,id}:{stats:Stats;id:number}){
  const [query,search]=useState('');
  const rows=stats.participants.filter(p=>(p.name+' '+p.group).toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <div className="facts">{[['Записаны',stats.registered],['Пришли',stats.checkedIn],['Явка',stats.attendanceRate===null?'—':Math.round(stats.attendanceRate*100)+'%']].map(([label,v])=><div key={label}><small>{label}</small><strong>{v}</strong></div>)}</div>
    <p>Ещё не отметились · {stats.participants.filter(p=>p.checkedAt===null).length}</p>
    <input type="search" aria-label="Поиск по имени или группе" placeholder="Поиск по имени или группе" value={query} onChange={e=>search(e.target.value)}/>
    <div className="buttons"><button className="outline" disabled={!rows.length} onClick={()=>download(rows,id)}>Скачать CSV · {rows.length}</button></div>
    {rows.length?<table><thead><tr><th>Имя</th><th>Группа</th><th>Статус · МСК</th></tr></thead>
      <tbody>{rows.map(p=><tr key={p.id}><td>{p.name}</td><td>{p.group||'—'}</td><td>{status(p)}<br/><small>{stamp(p.checkedAt)}</small></td></tr>)}</tbody>
    </table>:<p>{query?'Никого не нашли.':'Участников пока нет.'}</p>}
  </>
}
