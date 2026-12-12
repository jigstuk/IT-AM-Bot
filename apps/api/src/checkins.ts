import { Router } from 'express';
import { randomBytes, randomInt } from 'node:crypto';
import QRCode from 'qrcode';
import { z } from 'zod';
import { ApiError, hash, id } from './http';
import { db, now } from './db';
import { owned, eventFor } from './events';
import { enqueue } from './notifications';

export const checkins = Router();
const qr = z.object({ eventId: z.number().int().positive(), timestamp: z.number().int(), secret: z.string().length(32) });
const input = z.union([z.object({code:z.string().regex(/^\d{6}$/)}).strict(),z.object({payload:qr}).strict()]);
export async function issueQr(eventId:number) {
  const payload = {eventId,timestamp:now(),secret:randomBytes(24).toString('base64url')};
  const code = String(randomInt(1000000)).padStart(6,'0');
  const expiresAt = payload.timestamp + 600;
  const image = await QRCode.toDataURL(JSON.stringify(payload),{width:640,margin:4});
  db.prepare('INSERT OR REPLACE INTO qr_codes VALUES(?,?,?,?,?)').run(eventId,payload.timestamp,hash(payload.secret),hash(code),expiresAt);
  return {payload,code,expiresAt,image};
}
checkins.post('/:id/qr',async (req,res) => {
  const eventId = id.parse(req.params.id);
  owned(eventId,res.locals.user);
  res.set('Cache-Control','no-store').json(await issueQr(eventId));
});
// Лимит относится к пользователю и переживает перевыпуск QR в текущем процессе.
const failures = new Map<number,{count:number;until:number}>();
const sweep = setInterval(() => { for (const [user,item] of failures) if (item.until<=now()) failures.delete(user); },60000);
sweep.unref();
checkins.post('/:id/checkin',(req,res) => {
  const eventId = id.parse(req.params.id);
  const user = res.locals.user.id;
  const data = input.parse(req.body);
  const reward=db.transaction(() => {
    const event = eventFor(eventId,user);
    if (event.checkedIn) return 0;
    if (event.requiresRegistration && !event.registered) throw new ApiError(409,'Сначала запишитесь на мероприятие');
    const limit = failures.get(user);
    if (limit && limit.until>now() && limit.count>=8) throw new ApiError(429,'Попробуйте через минуту');
    const active = db.prepare('SELECT * FROM qr_codes WHERE event_id=? AND expires_at>?').get(eventId,now()) as
      { timestamp:number;manual_hash:string;secret_hash:string } | undefined;
    const valid = active && ('code' in data ? active.manual_hash === hash(data.code) :
      data.payload.eventId===eventId && data.payload.timestamp===active.timestamp && hash(data.payload.secret)===active.secret_hash);
    if (!active || !valid) {
      const entry = limit && limit.until>now() ? limit : { count:0,until:now()+60 };
      entry.count++;
      failures.set(user,entry);
      throw new ApiError(422,'Код неверен или истёк');
    }
    const coins=res.locals.user.role==='student' && event.organizerId!==user ? 50 : 0;
    db.prepare('INSERT INTO checkins(user_id,event_id,qr_code,reward) VALUES(?,?,?,?)').run(user,eventId,active.secret_hash,coins);
    enqueue(user,eventId,'checkin');
    failures.delete(user);
    return coins;
  }).immediate();
  res.json({checkedIn:true,reward,message:'Вы отмечены'});
});
