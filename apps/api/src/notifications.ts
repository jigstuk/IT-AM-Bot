import { Router } from 'express';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { db, now } from './db';
import { ApiError, hash, id } from './http';

export function enqueue(user: number, event: number, kind: 'registration'|'checkin'|'reminder', due = now()) {
  db.prepare('INSERT OR IGNORE INTO notifications(user_id,event_id,kind,due_at) VALUES (?,?,?,?)').run(user,event,kind,due);
}
export const jobs = Router();
jobs.use((req,_res,next) => {
  const key = process.env.BOT_SERVICE_TOKEN;
  if (!key || !timingSafeEqual(Buffer.from(hash('Bearer ' + key)), Buffer.from(hash(req.get('authorization') || ''))))
    throw new ApiError(403,'Требуется ключ сервиса');
  next();
});
jobs.post('/claim', (req,res) => {
  const limit = z.number().int().min(1).max(20).default(20).parse(req.body?.limit);
  const claim = db.transaction(() => {
    const lease = randomUUID();
    // Отбираем только реальные Telegram ID. Просроченные напоминания не отправляем.
    db.prepare(`UPDATE notifications SET lease=?, lease_until=? WHERE id IN (
      SELECT n.id FROM notifications n JOIN users u ON u.id=n.user_id LEFT JOIN events e ON e.id=n.event_id
      WHERE u.telegram_id>0 AND n.sent_at IS NULL AND n.failed_at IS NULL AND n.due_at<=? AND COALESCE(n.lease_until,0)<=?
      AND (kind!='reminder' OR unixepoch(e.date||'T'||e.time||':00+03:00')>?)
      ORDER BY n.due_at,n.id LIMIT ?)`).run(lease,now()+60,now(),now(),now(),limit);
    return db.prepare(`SELECT n.id,n.lease,n.kind,u.telegram_id AS telegramId,e.title,e.date,e.time,e.location
      FROM notifications n JOIN users u ON u.id=n.user_id LEFT JOIN events e ON e.id=n.event_id WHERE n.lease=?`).all(lease);
  });
  res.json(claim.immediate());
});
jobs.post('/:id/failure', (req,res) => {
  const {lease,retryAfter} = z.object({
    lease:z.string().uuid(), retryAfter:z.number().int().positive().safe().nullable()
  }).parse(req.body);
  const result = db.prepare(`UPDATE notifications SET lease=NULL,lease_until=?,failed_at=?
    WHERE id=? AND lease=? AND sent_at IS NULL AND failed_at IS NULL`)
    .run(retryAfter === null ? null : now()+retryAfter, retryAfter === null ? now() : null, id.parse(req.params.id), lease);
  if (!result.changes) throw new ApiError(409,'Резервирование задания уже завершено');
  res.sendStatus(204);
});
jobs.post('/:id/ack', (req,res) => {
  const result = db.prepare('UPDATE notifications SET sent_at=?,lease=NULL,lease_until=NULL WHERE id=? AND lease=? AND sent_at IS NULL')
    .run(now(),id.parse(req.params.id),z.string().uuid().parse(req.body?.lease));
  if (!result.changes) throw new ApiError(409,'Задание уже обработано или передано другому исполнителю');
  res.sendStatus(204);
});
