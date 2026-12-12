import type { Request, Response, NextFunction } from 'express';
import { createHash } from 'node:crypto';
import { z } from 'zod';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export const hash = (value: string) => createHash('sha256').update(value).digest('hex');
export const id = z.coerce.number().int().positive().safe();
export type User = { access:'owner'|'admin'|'organizer'|'none'; demoAccount:number; id: number; publicId:string; name: string; username: string | null; group: string; role: 'student' | 'organizer' | 'mentor' };
declare global { namespace Express { interface Locals { user: User } } }
export function errors(err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof z.ZodError) {
    res.status(400).json({ error: 'Проверьте параметры запроса', fields: err.issues.map(i => i.path.join('.')) });
    return;
  }
  if (err instanceof ApiError) { res.status(err.status).json({ error: err.message }); return; }
  if (err.status === 400 || err.status === 413) { res.status(err.status).json({ error: 'Некорректное тело запроса' }); return; }
  console.error(err);
  res.status(500).json({ error: 'Внутренняя ошибка сервера' });
}
