import React,{useEffect,useState} from 'react';
import {api,localDemo,User} from './api';

import {MyRanking} from './Leaderboard';
import {Modal} from './ui';

type Student={id:number;name:string;publicId:string;group:string;completedAt:number|null};
function Roster({course,token,refresh}:{course:number;token:string;refresh:()=>void}){
  const [students,setStudents]=useState<Student[]>();
  const [selected,select]=useState<Student>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const path='/mentor/courses/'+course+'/students';
  async function load(){
    setBusy(true);setError('');
    try{setStudents(await api<Student[]>(path,token))}
    catch(e){setError(e instanceof Error?e.message:'Не удалось загрузить список')}
    finally{setBusy(false)}
  }
  async function complete(person:Student){
    setBusy(true);setError('');
    try{
      await api(path+'/'+person.id+'/completion',token,'PUT');
      select(undefined);refresh();await load();
    }catch(e){setError(e instanceof Error?e.message:'Не удалось подтвердить курс')}
    finally{setBusy(false)}
  }
  return <>
    <div className="buttons">
      <button className="outline" disabled={busy} onClick={()=>students?setStudents(undefined):void load()}>{students?'Скрыть список':'Студенты курса'}</button>
      {students&&<button className="link" disabled={busy} onClick={load}>Обновить список</button>}
    </div>
    {!selected&&error&&<p role="alert">{error}</p>}
    {students?.map(s=><div className="accessBox" key={s.id}>
      <b>{s.name}</b><small>{s.group||'Без группы'} · {s.publicId}</small>
      {s.completedAt?<strong className="success">✓ Курс завершён</strong>:
        <button className="solid" disabled={busy} onClick={()=>{setError('');select(s)}}>Подтвердить прохождение</button>}
    </div>)}
    {selected&&<Modal title="Подтвердить прохождение?" close={()=>{if(!busy)select(undefined)}}>
      <p>{selected.name} · {selected.publicId}</p>
      <p>Студент получит 150 коинов и кубок курса. Отменить подтверждение нельзя.</p>
      {error&&<p role="alert">{error}</p>}
      <button className="solid" disabled={busy} onClick={()=>complete(selected)}>Подтвердить</button>
    </Modal>}
  </>
}

type StudentStats = {completed:number;visits:number;played:number;wins:number;balance:number};
type CourseStats = {id:number;title:string;enrolled:number;completed:number;percent:number|null};

export function ProfileStats({token,user,visitor=false}:{token:string;user:User;visitor?:boolean}) {
  const [stats,setStats]=useState<StudentStats>();
  const [courses,setCourses]=useState<CourseStats[]>();
  const [error,setError]=useState('');
  const [refresh,setRefresh]=useState(0);
  const mentor=user.role==='mentor';

  useEffect(()=>{
    let active=true;
    async function load() {
      try {
        if (mentor) {
          const result=await api<CourseStats[]>('/mentor/courses',token);
          if (active) setCourses(result);
        } else {
          const result=await api<StudentStats>(visitor?'/people/'+user.id+'/stats':'/profile/stats',token);
          if (active) setStats(result);
        }
        if (active) setError('');
      } catch (e) {
        if (active) setError(e instanceof Error?e.message:'Ошибка загрузки статистики');
      }
    }
    void load();
    window.addEventListener('focus',load);
    return ()=>{active=false;window.removeEventListener('focus',load)};
  },[token,mentor,refresh,visitor,user.id]);

  return <section className="progressPanel">
    <div className="duelHead">
      <h2>{mentor?'Мои курсы':visitor?'Статистика':'Моя статистика'}</h2>
      <button className="link" onClick={()=>setRefresh(value=>value+1)}>Обновить</button>
    </div>
    {localDemo() && <small>Демонстрационные данные</small>}
    {error && <p role="alert">{error}</p>}
    {!error && !stats && !courses && <p>Загружаем статистику…</p>}
    {stats && <dl className="statGrid">
      {[
        ['Завершено курсов',stats.completed],['Посещено событий',stats.visits],
        ['Сыграно дуэлей',stats.played],['Побед',stats.wins],['Коинов',stats.balance]
      ].map(([label,count])=><div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}
    </dl>}
    {stats&&!visitor&&<MyRanking token={token} key={refresh}/>}
    {courses?.map(course=><article key={course.id} className="courseStats">
      <h3>{course.title}</h3>
      <dl className="statGrid">
        <div><dt>Записались</dt><dd>{course.enrolled}</dd></div>
        <div><dt>Завершили</dt><dd>{course.completed}</dd></div>
        <div><dt>Доля завершивших</dt><dd>{course.percent===null?'—':course.percent+'%'}</dd></div>
      </dl>
      {course.percent===null?<small>Пока нет записей</small>:
        <progress value={course.completed} max={course.enrolled} aria-label="Завершили курс"/>}
      <Roster course={course.id} token={token} refresh={()=>setRefresh(n=>n+1)}/>
    </article>)}
  </section>;
}
