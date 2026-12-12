import { Router, type RequestHandler } from 'express';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { db, demo, now } from './db';
import { ApiError, hash, type User } from './http';

export const auth = Router();
export const effectiveRole = `CASE WHEN (u.role='student' OR u.telegram_id>0) AND EXISTS
  (SELECT 1 FROM course_mentors m WHERE m.user_id=u.id) THEN 'mentor' WHEN u.telegram_id>0 THEN 'student' ELSE u.role END`;
export const accessLevel = `CASE WHEN u.telegram_id=-99 THEN '${demo?'owner':'none'}'
  ELSE COALESCE((SELECT level FROM access_roles WHERE user_id=u.id),CASE WHEN u.role='organizer' THEN 'organizer' ELSE 'none' END) END`;
const publicFields = `u.id,u.public_id AS publicId,u.name,u.username,u."group",${effectiveRole} AS role,${accessLevel} AS access,u.telegram_id<0 AS demoAccount`;
function session(userId: number) {
  const token = randomBytes(32).toString('base64url');
  db.prepare('DELETE FROM sessions WHERE expires_at<=?').run(now());
  const expiresAt = now() + 86400;
  db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(hash(token), userId, expiresAt);
  const user = db.prepare('SELECT ' + publicFields + ' FROM users u WHERE u.id=?').get(userId);
  return { token, expiresAt, user };
}
auth.post('/demo', (req, res) => {
  if (!demo) throw new ApiError(404, 'Маршрут недоступен');
  const role = z.enum(['student','organizer','opponent','mentorPython','mentorUX','admin']).parse(req.body?.role);
  const demoIds = {student:-1,organizer:-2,opponent:-3,mentorPython:-5,mentorUX:-6,admin:-99};
  const row = db.prepare('SELECT id FROM users WHERE telegram_id=?').get(demoIds[role]) as { id: number } | undefined;
  if (!row) throw new ApiError(409, 'Для демо используйте отдельную пустую базу');
  res.json(session(row.id));
});
auth.post('/telegram', (req, res) => {
  const token = process.env.BOT_TOKEN;
  if (!token) throw new ApiError(503, 'Вход через Telegram ещё не настроен');
  const data = new URLSearchParams(z.string().max(16384).parse(req.body?.initData));
  const signature = data.get('hash') || '';
  if (new Set(data.keys()).size !== data.size) throw new ApiError(401, 'Повторяющийся параметр');
  data.delete('hash');
  data.sort();
  const payload = Array.from(data, ([key,value]) => key + '=' + value).join('\n');
  const secret = createHmac('sha256','WebAppData').update(token).digest();
  const expected = createHmac('sha256',secret).update(payload).digest();
  const age = now() - Number(data.get('auth_date'));
  if (!/^[a-f0-9]{64}$/.test(signature) || !timingSafeEqual(expected, Buffer.from(signature,'hex')) ||
      !Number.isSafeInteger(age) || age < -30 || age > 3600) throw new ApiError(401,'Данные входа недействительны');
  let raw: unknown;
  try { raw = JSON.parse(data.get('user') || 'null'); } catch { throw new ApiError(401,'Нет данных пользователя'); }
  const user = z.object({ id: z.number().int().positive().safe(), first_name: z.string().min(1),
    last_name: z.string().optional(), username: z.string().optional() }).parse(raw);
  const role = (process.env.ORGANIZER_TELEGRAM_IDS || '').split(',').map(s=>s.trim()).includes(String(user.id)) ? 'organizer' : 'student';
  const row = db.prepare(`INSERT INTO users(telegram_id,name,username,role) VALUES(?,?,?,?)
    ON CONFLICT(telegram_id) DO UPDATE SET name=excluded.name,username=excluded.username,role=excluded.role RETURNING id`)
    .get(user.id,[user.first_name,user.last_name].filter(Boolean).join(' '),user.username ?? null,role) as { id: number };
  res.json(session(row.id));
});
export const authenticated: RequestHandler = (req,res,next) => {
  const token = req.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]+)$/)?.[1];
  const user = token && db.prepare('SELECT ' + publicFields + ' FROM users u JOIN sessions s ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND (u.telegram_id>0 OR ?=1)')
    .get(hash(token),now(),Number(demo)) as User | undefined;
  if (!user) throw new ApiError(401,'Войдите в Mini App');
  res.locals.user = user;
  next();
};
