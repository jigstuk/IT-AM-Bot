import { Router } from 'express';
import { z } from 'zod';
import { accessLevel } from './auth';
import { db } from './db';
import { ApiError, id, type User } from './http';

export const access = Router();
const field = z.string().trim().min(1);
const application = z.object({
  club: field.max(100), position: field.max(100), plans: field.max(600)
}).strict();

access.get('/request', (_req,res)=>{
  res.json(db.prepare('SELECT status FROM organizer_requests WHERE user_id=? ORDER BY id DESC LIMIT 1')
    .get(res.locals.user.id) ?? {status:null});
});
access.post('/request',(req,res)=>{
  const user=res.locals.user;
  if(user.access!=='none') throw new ApiError(409,'Доступ уже открыт');
  const {club,position,plans}=application.parse(req.body);
  const result=db.prepare(`INSERT INTO organizer_requests(user_id,club,position,plans)
    VALUES(?,?,?,?) ON CONFLICT DO NOTHING`).run(user.id,club,position,plans);
  if(!result.changes) throw new ApiError(409,'Заявка уже на рассмотрении');
  res.status(201).json({status:'pending'});
});

access.use((_req,res,next)=>{
  if(!['owner','admin'].includes(res.locals.user.access)) throw new ApiError(403,'Нужны права администратора');
  next();
});
// Демоадминистратор и реальные администраторы видят разные наборы аккаунтов.
const scope='u.telegram_id<>-4 AND (u.telegram_id<0)=?';
access.get('/admin',(_req,res)=>{
  const space=res.locals.user.demoAccount;
  const users=db.prepare(`SELECT u.id,u.name,u.public_id AS publicId,${accessLevel} AS access
    FROM users u WHERE ${scope} ORDER BY u.name`).all(space);
  const requests=db.prepare(`SELECT r.id,u.name,u.public_id AS publicId,r.club,r.position,r.plans
    FROM organizer_requests r JOIN users u ON u.id=r.user_id WHERE r.status='pending' AND ${scope}
    ORDER BY r.id`).all(space);
  const totals=db.prepare(`SELECT count(*) AS events,
    (SELECT count(*) FROM registrations r JOIN events e ON e.id=r.event_id JOIN users u ON u.id=e.organizer_id WHERE ${scope}) AS registrations,
    (SELECT count(*) FROM checkins c JOIN events e ON e.id=c.event_id JOIN users u ON u.id=e.organizer_id WHERE ${scope}) AS visits
    FROM events e JOIN users u ON u.id=e.organizer_id WHERE ${scope}`).get(space,space,space);
  const achievements=db.prepare(`SELECT a.id,u.name,u.public_id AS publicId,a.title,a.evidence
    FROM achievements a JOIN users u ON u.id=a.user_id
    WHERE a.status='submitted' AND a.user_id<>? AND ${scope} ORDER BY a.id`).all(res.locals.user.id,space);
  const courses=res.locals.user.access==='owner'?db.prepare(`SELECT c.id,c.title,u.public_id AS publicId,u.name
    FROM courses c LEFT JOIN course_mentors m ON c.id=m.course_id LEFT JOIN users u ON u.id=m.user_id
    WHERE c.kind='course' AND (m.user_id IS NULL OR (${scope})) ORDER BY c.title`).all(space):[];
  res.json({users,requests,totals,achievements,courses});
});

access.put('/courses/:course/mentor',(req,res)=>{
  const admin=res.locals.user;
  if(admin.access!=='owner') throw new ApiError(403,'Назначать менторов может только главный администратор');
  const course=id.parse(req.params.course);
  const publicId=z.string().trim().toUpperCase().regex(/^AM-[A-Z0-9]{5}$/).parse(req.body?.publicId);
  db.transaction(()=>{
    if(!db.prepare("SELECT 1 FROM courses WHERE id=? AND kind='course'").get(course))
      throw new ApiError(404,'Курс не найден');
    const target=db.prepare(`SELECT u.id FROM users u WHERE u.public_id=? AND ${scope}
      AND (u.role='student' OR u.telegram_id>0)`).pluck().get(publicId,admin.demoAccount);
    if(!target) throw new ApiError(404,'Профиль для назначения не найден');
    if(target===admin.id) throw new ApiError(403,'Нельзя назначить себя');
    if(db.prepare(`SELECT 1 FROM course_mentors m JOIN users u ON u.id=m.user_id
      WHERE m.course_id=? AND NOT (${scope})`).get(course,admin.demoAccount))
      throw new ApiError(403,'Курс недоступен');
    db.prepare('DELETE FROM course_mentors WHERE course_id=?').run(course);
    db.prepare('INSERT INTO course_mentors(course_id,user_id) VALUES(?,?)').run(course,target);
  }).immediate();
  res.sendStatus(204);
});

access.put('/achievements/:id',(req,res)=>{
  const admin=res.locals.user;
  const {status,comment}=z.object({
    status:z.enum(['approved','rejected']),comment:z.string().trim().max(600).default('')
  }).strict().parse(req.body);
  if(status==='rejected'&&!comment) throw new ApiError(400,'Укажите причину отказа');
  const achievement=id.parse(req.params.id);
  const reward=status==='approved'?75:0;
  db.transaction(()=>{
    const entry=db.prepare(`SELECT a.user_id FROM achievements a JOIN users u ON u.id=a.user_id
      WHERE a.id=? AND ${scope}`).get(achievement,admin.demoAccount) as {user_id:number}|undefined;
    if(!entry) throw new ApiError(404,'Заявка не найдена');
    if(entry.user_id===admin.id) throw new ApiError(403,'Вашу заявку должен проверить другой администратор');
    const changed=db.prepare(`UPDATE achievements SET status=?,comment=?,reward=?,reviewed_by=?,reviewed_at=unixepoch()
      WHERE id=? AND status='submitted'`).run(status,comment,reward,admin.id,achievement);
    if(!changed.changes) throw new ApiError(409,'Заявка уже рассмотрена. Обновите список.');
  }).immediate();
  res.json({status,reward});
});

function decide(admin:User,userId:number,status:'approved'|'rejected'){
  const result=db.prepare(`UPDATE organizer_requests SET status=?,reviewed_by=?,reviewed_at=unixepoch()
    WHERE user_id=? AND status='pending'`).run(status,admin.id,userId);
  if(result.changes && !admin.demoAccount){
    db.prepare('INSERT INTO notifications(user_id,kind,due_at) VALUES(?,?,unixepoch())').run(userId,status);
  }
}
function grant(admin:User,target:number,level:'admin'|'organizer'|'none'){
  const current=db.prepare(`SELECT ${accessLevel} FROM users u WHERE u.id=? AND ${scope}`)
    .pluck().get(target,admin.demoAccount);
  if(!current) throw new ApiError(404,'Пользователь не найден');
  if(target===admin.id || current==='owner' ||
     ((current==='admin'||level==='admin') && admin.access!=='owner')){
    throw new ApiError(403,'Нельзя изменить эти права');
  }
  db.prepare(`INSERT INTO access_roles(user_id,level) VALUES(?,?)
    ON CONFLICT(user_id) DO UPDATE SET level=excluded.level`).run(target,level);
  if(level!=='none') decide(admin,target,'approved');
}
access.post('/requests/:id',(req,res)=>{
  const admin=res.locals.user;
  const status=z.enum(['approved','rejected']).parse(req.body?.status);
  db.transaction(()=>{
    const target=db.prepare(`SELECT r.user_id FROM organizer_requests r JOIN users u ON u.id=r.user_id
      WHERE r.id=? AND r.status='pending' AND ${scope}`).pluck().get(id.parse(req.params.id),admin.demoAccount) as number|undefined;
    if(!target) throw new ApiError(409,'Заявка недоступна или уже рассмотрена');
    if(status==='approved') grant(admin,target,'organizer');
    else decide(admin,target,status);
  }).immediate();
  res.sendStatus(204);
});
access.put('/users/:id',(req,res)=>{
  const level=z.enum(['none','organizer','admin']).parse(req.body?.level);
  db.transaction(()=>grant(res.locals.user,id.parse(req.params.id),level)).immediate();
  res.sendStatus(204);
});
