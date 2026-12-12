import { Router } from 'express';
import { z } from 'zod';
import { db } from './db';
import { effectiveRole } from './auth';
import { canChallenge, settleDueBattles } from './battles';
import { coinBalance, roomPreview } from './room';
import { savedPortfolio, shelfProject } from './portfolio';
import { ApiError, id } from './http';

export const catalog = Router();
const courseList=`SELECT c.id,c.title,c.description,c.schedule,c.kind,COALESCE(u.name,c.mentor) AS mentor
  FROM courses c LEFT JOIN course_mentors m ON c.id=m.course_id LEFT JOIN users u ON u.id=m.user_id`;
catalog.get('/courses',(_req,res) => {
  const rows = db.prepare(`SELECT c.*,EXISTS(SELECT 1 FROM enrollments x WHERE x.course_id=c.id AND x.user_id=?) AS enrolled,
    (SELECT completed_at FROM enrollments WHERE user_id=? AND course_id=c.id) AS completedAt,
    (SELECT reward FROM enrollments WHERE user_id=? AND course_id=c.id) AS reward
    FROM (${courseList}) c ORDER BY c.id`).all(res.locals.user.id,res.locals.user.id,res.locals.user.id) as {enrolled:number}[];
  res.json(rows.map(r=>({...r,enrolled:!!r.enrolled})));
});
catalog.put('/courses/:id/enrollment',(req,res) => {
  if (res.locals.user.role==='mentor') throw new ApiError(403,'Войдите как студент');
  const course = id.parse(req.params.id);
  if (!db.prepare('SELECT id FROM courses WHERE id=?').get(course)) throw new ApiError(404,'Курс не найден');
  db.prepare('INSERT OR IGNORE INTO enrollments(user_id,course_id) VALUES(?,?)').run(res.locals.user.id,course);
  res.json({enrolled:true});
});
catalog.get('/mentors',(_req,res) => { res.json(db.prepare(`SELECT DISTINCT mentor AS name FROM (${courseList}) ORDER BY mentor`).all()); });
catalog.get('/people',(_req,res) => { res.json(db.prepare(`SELECT u.id,u.public_id AS publicId,u.name,${effectiveRole} AS role FROM users u WHERE u.telegram_id<>-4 ORDER BY name`).all()); });

const studentStats=()=>db.transaction((user:number)=>{
  settleDueBattles(user);
  const counts=db.prepare(`SELECT
    (SELECT COUNT(*) FROM enrollments e JOIN courses c ON c.id=e.course_id
      WHERE e.user_id=@user AND e.completed_at IS NOT NULL AND c.kind='course') AS completed,
    (SELECT COUNT(*) FROM checkins WHERE user_id=@user) AS visits,
    COUNT(*) AS played, COUNT(CASE WHEN winner=@user THEN 1 END) AS wins
    FROM battles WHERE state='finished' AND (challenger=@user OR opponent=@user)`).get({user}) as object;
  return {...counts,balance:coinBalance(user)};
});
catalog.get('/profile/stats',(_req,res)=>{
  if (res.locals.user.role!=='student') throw new ApiError(403,'Статистика доступна студенту');
  res.json(studentStats().immediate(res.locals.user.id));
});

catalog.get('/mentor/courses',(_req,res)=>{
  const rows=db.prepare(`SELECT c.id,c.title,COUNT(u.id) AS enrolled,
    COUNT(CASE WHEN u.id IS NOT NULL THEN e.completed_at END) AS completed
    FROM course_mentors m JOIN courses c ON c.id=m.course_id
    LEFT JOIN enrollments e ON e.course_id=c.id
    LEFT JOIN users u ON u.id=e.user_id AND (u.telegram_id<0)=?
    WHERE m.user_id=? AND c.kind='course' GROUP BY c.id ORDER BY c.title`)
    .all(res.locals.user.demoAccount,res.locals.user.id) as {id:number;title:string;enrolled:number;completed:number}[];
  if (!rows.length) throw new ApiError(403,'Нет назначенных курсов');
  res.json(rows.map(row=>({...row,percent:row.enrolled?Math.round(100*row.completed/row.enrolled):null})));
});

function assignedCourse(value:unknown,mentor:number){
  const course=id.parse(value);
  if(!db.prepare(`SELECT 1 FROM course_mentors m JOIN courses c ON c.id=m.course_id
    WHERE m.user_id=? AND c.id=? AND c.kind='course'`).get(mentor,course))
    throw new ApiError(403,'Курс не назначен этому ментору');
  return course;
}
catalog.get('/mentor/courses/:course/students',(req,res)=>{
  const course=assignedCourse(req.params.course,res.locals.user.id);
  res.json(db.prepare(`SELECT u.id,u.public_id AS publicId,u.name,u."group",e.completed_at AS completedAt
    FROM enrollments e JOIN users u ON e.user_id=u.id
    WHERE e.course_id=? AND (u.telegram_id<0)=? ORDER BY e.completed_at IS NOT NULL,u.name`).all(course,res.locals.user.demoAccount));
});
catalog.put('/mentor/courses/:course/students/:student/completion',(req,res)=>{
  const mentor=res.locals.user.id;
  const student=id.parse(req.params.student);
  if(student===mentor) throw new ApiError(403,'Нельзя подтвердить собственное прохождение');
  const reward=db.transaction(()=>{
    const course=assignedCourse(req.params.course,mentor);
    const entry=db.prepare(`SELECT e.completed_at FROM enrollments e JOIN users u ON u.id=e.user_id
      WHERE e.course_id=? AND e.user_id=? AND (u.telegram_id<0)=?`).get(course,student,res.locals.user.demoAccount) as {completed_at:number|null}|undefined;
    if(!entry) throw new ApiError(404,'Студент не записан на этот курс');
    if(entry.completed_at!==null) return 0;
    db.prepare(`UPDATE enrollments SET completed_at=unixepoch(),confirmed_by=?,reward=150,
      displayed=NOT EXISTS(SELECT 1 FROM enrollments WHERE user_id=? AND reward>0)
      WHERE course_id=? AND user_id=?`).run(mentor,student,course,student);
    return 150;
  }).immediate();
  res.json({completed:true,reward});
});

function person(value:unknown){
  const user=db.prepare(`SELECT u.id,u.public_id AS publicId,u.name,u."group",${effectiveRole} AS role
    FROM users u WHERE u.id=? AND u.telegram_id<>-4`).get(id.parse(value)) as
    {id:number;publicId:string;name:string;group:string;role:string}|undefined;
  if(!user) throw new ApiError(404,'Профиль не найден');
  return user;
}

function connections(target:number,viewer:number){
  const counts=db.prepare(`SELECT
    (SELECT COUNT(*) FROM follows WHERE followed=@target) AS followers,
    (SELECT COUNT(*) FROM follows WHERE follower=@target) AS following,
    EXISTS(SELECT 1 FROM follows WHERE follower=@viewer AND followed=@target) AS subscribed`)
    .get({target,viewer}) as {followers:number;following:number;subscribed:number};
  return {...counts,subscribed:!!counts.subscribed};
}

catalog.get('/people/:id',(req,res)=>{
  const user=person(req.params.id);
  const soundtrack=db.prepare('SELECT title,artist,url FROM soundtracks WHERE user_id=?').get(user.id)??null;
  const student=user.role==='student';
  res.json({user,soundtrack,canChallenge:canChallenge(res.locals.user.id,user.id),connections:connections(user.id,res.locals.user.id),
    approvedTitles:db.prepare("SELECT title FROM achievements WHERE user_id=? AND status='approved' ORDER BY reviewed_at DESC,id DESC").pluck().all(user.id),
    room:roomPreview(user.id),portfolio:student?savedPortfolio(user.id):null,
    project:student?shelfProject(user.id):null});
});
catalog.get('/people/:id/stats',(req,res)=>{
  const user=person(req.params.id);
  if(user.role!=='student') throw new ApiError(404,'Статистика студента не найдена');
  res.json(studentStats().immediate(user.id));
});
catalog.get('/profile/connections/:type',(req,res)=>{
  const followers=z.enum(['followers','following']).parse(req.params.type)==='followers';
  const rows=db.prepare(`SELECT u.id,u.name FROM follows f
    JOIN users u ON u.id=${followers?'f.follower':'f.followed'}
    WHERE ${followers?'f.followed':'f.follower'}=? ORDER BY u.name,u.id`).all(res.locals.user.id);
  res.json(rows);
});
const changeFollow=()=>db.transaction((viewer:number,target:number,follow:boolean)=>{
  if(viewer===target) throw new ApiError(400,'Нельзя подписаться на себя');
  if(follow) db.prepare('INSERT OR IGNORE INTO follows(follower,followed) VALUES(?,?)').run(viewer,target);
  else db.prepare('DELETE FROM follows WHERE follower=? AND followed=?').run(viewer,target);
  return connections(target,viewer);
});
catalog.put('/people/:id/follow',(req,res)=>{
  res.json(changeFollow().immediate(res.locals.user.id,person(req.params.id).id,true));
});
catalog.delete('/people/:id/follow',(req,res)=>{
  res.json(changeFollow().immediate(res.locals.user.id,person(req.params.id).id,false));
});

catalog.get('/profile',(_req,res) => {
  const user = res.locals.user;
  const visits = db.prepare(`SELECT e.id AS eventId,e.title,e.date,e.time,e.location,c.checked_at AS checkedAt,c.reward
    FROM checkins c JOIN events e ON e.id=c.event_id WHERE c.user_id=? ORDER BY c.checked_at DESC`).all(user.id);
  const achievements = db.prepare('SELECT id,title,evidence,status,comment,reward,reviewed_at AS reviewedAt,created_at AS createdAt FROM achievements WHERE user_id=? ORDER BY id DESC').all(user.id);
  const soundtrack=db.prepare('SELECT title,artist,url FROM soundtracks WHERE user_id=?').get(user.id) ?? null;
  res.json({user,visits,achievements,soundtrack});
});
const trackText=z.string().trim().min(1).max(150);
catalog.put('/profile/soundtrack',(req,res)=>{
  const track=z.object({
    title:trackText,artist:trackText,url:z.string().trim().max(2048).default('')
  }).parse(req.body);
  if(track.url){
    const url=URL.canParse(track.url)?new URL(track.url):null;
    if(!url || !['https:','http:'].includes(url.protocol) || url.username || url.password)
      throw new ApiError(400,'Укажите ссылку с https:// или http:// без логина и пароля');
  }
  db.prepare(`INSERT INTO soundtracks(user_id,title,artist,url) VALUES(?,?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET title=excluded.title,artist=excluded.artist,url=excluded.url`)
    .run(res.locals.user.id,track.title,track.artist,track.url);
  res.json(track);
});
catalog.patch('/profile',(req,res) => {
  const group = z.string().trim().min(1).max(64).parse(req.body?.group);
  db.prepare('UPDATE users SET "group"=? WHERE id=?').run(group,res.locals.user.id);
  res.json({...res.locals.user,group});
});
catalog.post('/profile/achievements',(req,res) => {
  const data = z.object({title:z.string().trim().min(1).max(200),evidence:z.string().trim().min(1).max(2000)}).parse(req.body);
  const result = db.prepare(`INSERT INTO achievements(user_id,title,evidence)
    SELECT @user,@title,@evidence WHERE NOT EXISTS(
      SELECT 1 FROM achievements WHERE user_id=@user AND title=@title AND evidence=@evidence AND status IN ('submitted','approved')
    )`).run({user:res.locals.user.id,...data});
  if(!result.changes) throw new ApiError(409,'Это достижение уже отправлено или подтверждено');
  res.status(201).json({id:Number(result.lastInsertRowid),...data,status:'submitted'});
});
