import { Router } from 'express';
import { z } from 'zod';
import { db, now, startsAt } from './db';
import { ApiError, id, type User } from './http';
import { enqueue } from './notifications';

const short = z.string().trim().min(1).max(200);
const fields = z.object({
  title: short, description: z.string().trim().min(1).max(8000), location: short, type: short,
  date: z.string().date(), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  requiresRegistration: z.boolean(), speakers: z.array(short).max(30).optional()
}).strict();
type EventRow = {
  id: number; organizerId: number; date: string; time: string; title: string; description: string;
  type: string; location: string; speakers: string; requiresRegistration: number; registered: number; checkedIn: number; reward:number;
};
const select = `SELECT e.id,e.organizer_id AS organizerId,e.title,e.description,e.date,e.time,e.location,
  e.type,e.speakers,e.requires_registration AS requiresRegistration,
  EXISTS(SELECT 1 FROM registrations r WHERE r.event_id=e.id AND r.user_id=@user) AS registered,
  EXISTS(SELECT 1 FROM checkins c WHERE c.event_id=e.id AND c.user_id=@user) AS checkedIn,
  COALESCE((SELECT reward FROM checkins WHERE user_id=@user AND event_id=e.id),0) AS reward FROM events e`;
function view(row: EventRow) {
  return { ...row, speakers: JSON.parse(row.speakers) as string[], requiresRegistration: !!row.requiresRegistration,
    registered: !!row.registered, checkedIn: !!row.checkedIn };
}
export function eventFor(eventId: number, user: number) {
  const row = db.prepare(select + ' WHERE e.id=@eventId').get({eventId,user}) as EventRow | undefined;
  if (!row) throw new ApiError(404,'Мероприятие не найдено');
  return view(row);
}
export function owned(eventId: number, user: User) {
  const event = eventFor(eventId,user.id);
  const admin = user.access==='admin'||user.access==='owner';
  const sameSpace = db.prepare('SELECT (telegram_id<0)=? FROM users WHERE id=?').pluck().get(user.demoAccount,event.organizerId);
  if (!sameSpace || user.access==='none' || (!admin && event.organizerId !== user.id)) throw new ApiError(403,'Требуются права организатора этого мероприятия');
  return event;
}
export const events = Router();
events.get('/', (req,res) => {
  const { q,filter,period } = z.object({ q: z.string().max(200).default(''),
    filter: z.enum(['all','free','application','mine','organized']).default('all'),
    period: z.enum(['all','today']).default('all') }).parse(req.query);
  const conditions: string[] = [];
  if (filter === 'free') conditions.push('e.requires_registration=0');
  if (filter === 'application') conditions.push('e.requires_registration=1');
  if (filter === 'mine') conditions.push('registered=1 OR checkedIn=1');
  if (filter === 'organized') conditions.push('e.organizer_id=@user');
  if (period === 'today') conditions.push("e.date BETWEEN date('now','+3 hours') AND date('now','+3 hours','+1 day')");
  const where = conditions.length ? ' WHERE ' + conditions.map(c=>'(' + c + ')').join(' AND ') : '';
  const rows = db.prepare(select + where + ' ORDER BY e.date,e.time,e.id').all({user:res.locals.user.id}) as EventRow[];
  res.json(rows.filter(row => row.title.toLocaleLowerCase('ru').includes(q.trim().toLocaleLowerCase('ru'))).map(view));
});
events.get('/analytics',(req,res)=>{
  const user=res.locals.user;
  if(user.access==='none') throw new ApiError(403,'Требуются права организатора');
  const period=z.enum(['7','30','all']).default('30').parse(req.query.period);
  const scope={user:user.id,admin:Number(user.access!=='organizer'),demo:user.demoAccount,
    days:period==='all'?null:'-'+(Number(period)-1)+' days',now:now()};
  const base=`WITH scoped AS (
    SELECT e.id,e.title,e.date,unixepoch(e.date||'T'||e.time||':00+03:00') AS start
    FROM events e JOIN users o ON o.id=e.organizer_id
    WHERE (@admin=1 OR e.organizer_id=@user) AND (o.telegram_id<0)=@demo
    AND (@days IS NULL OR e.date>=date(@now,'unixepoch','+3 hours',@days))
  ), past AS (SELECT * FROM scoped WHERE start<=@now) `;
  const result=db.transaction(()=>{
    const upcoming=db.prepare(base+'SELECT count(*) FROM scoped WHERE start>@now').pluck().get(scope);
    const rows=db.prepare(base+`SELECT p.id,p.title,p.date,
      (SELECT count(*) FROM registrations r WHERE r.event_id=p.id) AS registered,
      (SELECT count(*) FROM checkins c WHERE c.event_id=p.id) AS visits,
      (SELECT count(*) FROM registrations r JOIN checkins c USING(event_id,user_id) WHERE r.event_id=p.id) AS matched
      FROM past p ORDER BY p.start,p.id`).all(scope);
    const people=db.prepare(base+`, audience AS (
      SELECT c.user_id,count(*) AS n FROM checkins c JOIN past p ON p.id=c.event_id GROUP BY c.user_id)
      SELECT count(*) AS visitors,count(CASE WHEN n>1 THEN 1 END) AS "returning" FROM audience`).get(scope);
    const groups=db.prepare(base+`SELECT u."group" AS name,count(*) AS visits
      FROM checkins c JOIN past p ON p.id=c.event_id JOIN users u ON u.id=c.user_id
      GROUP BY u."group" ORDER BY visits DESC,name`).all(scope);
    return {upcoming,rows,people,groups};
  });
  res.json(result());
});
events.get('/:id',(req,res) => { res.json(eventFor(id.parse(req.params.id),res.locals.user.id)); });
events.post('/',(req,res) => {
  const user = res.locals.user;
  if (user.access==='none') throw new ApiError(403,'Требуются права организатора');
  const data = fields.parse(req.body);
  const result = db.prepare(`INSERT INTO events(organizer_id,title,description,date,time,location,type,requires_registration,speakers)
    VALUES(@organizerId,@title,@description,@date,@time,@location,@type,@requiresRegistration,@speakers)`)
    .run({...data,organizerId:user.id,requiresRegistration:Number(data.requiresRegistration),speakers:JSON.stringify(data.speakers ?? [])});
  res.status(201).json(eventFor(Number(result.lastInsertRowid),user.id));
});
events.patch('/:id',(req,res) => {
  const eventId = id.parse(req.params.id);
  const user = res.locals.user;
  const patch = fields.partial().parse(req.body);
  db.transaction(() => {
    const current = owned(eventId,user);
    const data = { ...current,...patch };
    db.prepare(`UPDATE events SET title=@title,description=@description,date=@date,time=@time,
      location=@location,type=@type,requires_registration=@requiresRegistration,speakers=@speakers WHERE id=@id`)
      .run({...data,requiresRegistration:Number(data.requiresRegistration),speakers:JSON.stringify(data.speakers)});
    if (data.date !== current.date || data.time !== current.time) {
      db.prepare("DELETE FROM notifications WHERE event_id=? AND kind='reminder' AND sent_at IS NULL").run(eventId);
      const due = startsAt(data)-3600;
      if (due > now()) db.prepare(`INSERT OR IGNORE INTO notifications(user_id,event_id,kind,due_at)
        SELECT user_id,event_id,'reminder',? FROM registrations WHERE event_id=?`).run(due,eventId);
    }
  }).immediate();
  res.json(eventFor(eventId,user.id));
});
events.put('/:id/registration',(req,res) => {
  const eventId = id.parse(req.params.id);
  const user = res.locals.user.id;
  db.transaction(() => {
    const event = eventFor(eventId,user);
    if (event.registered) return;
    if (!event.requiresRegistration || startsAt(event)<=now()) throw new ApiError(409,'Запись на это событие недоступна');
    db.prepare('INSERT INTO registrations(user_id,event_id) VALUES(?,?)').run(user,eventId);
    enqueue(user,eventId,'registration');
    const due = startsAt(event)-3600;
    if (due > now()) enqueue(user,eventId,'reminder',due);
  }).immediate();
  res.json(eventFor(eventId,user));
});
events.delete('/:id/registration',(req,res) => {
  const eventId = id.parse(req.params.id);
  const user = res.locals.user.id;
  db.transaction(() => {
    if (eventFor(eventId,user).checkedIn) throw new ApiError(409,'Посещение уже подтверждено');
    db.prepare('DELETE FROM registrations WHERE user_id=? AND event_id=?').run(user,eventId);
    db.prepare("DELETE FROM notifications WHERE user_id=? AND event_id=? AND kind IN ('reminder','registration')").run(user,eventId);
  }).immediate();
  res.sendStatus(204);
});
events.get('/:id/participants',(req,res) => {
  const eventId = id.parse(req.params.id);
  owned(eventId,res.locals.user);
  const rows = db.prepare(`WITH people AS (
    SELECT user_id FROM registrations WHERE event_id=@eventId UNION SELECT user_id FROM checkins WHERE event_id=@eventId)
    SELECT u.id,u.name,u."group",r.created_at AS registeredAt,c.checked_at AS checkedAt,
    CASE WHEN c.id IS NULL THEN 'registered' ELSE 'checked_in' END AS status FROM people p JOIN users u ON u.id=p.user_id
    LEFT JOIN registrations r ON r.user_id=u.id AND r.event_id=@eventId
    LEFT JOIN checkins c ON c.user_id=u.id AND c.event_id=@eventId ORDER BY u.name`)
    .all({ eventId }) as { registeredAt: number|null; checkedAt: number|null }[];
  const registered = rows.filter(r=>r.registeredAt !== null);
  res.json({ participants: rows, registered: registered.length, checkedIn: rows.filter(r=>r.checkedAt !== null).length,
    attendanceRate: registered.length ? registered.filter(r=>r.checkedAt !== null).length / registered.length : null });
});
