import { z } from 'zod';

const jobSchema = z.object({
  id: z.number().int().positive(), lease: z.string().uuid(), telegramId: z.number().int().positive(),
  kind: z.enum(['registration','reminder','checkin','approved','rejected']), title: z.string().nullable(), date: z.string().nullable(),
  time: z.string().nullable(), location: z.string().nullable()
});
export type Job = z.infer<typeof jobSchema>;

export function message(job: Job) {
  if(job.kind==='approved') return 'Заявка одобрена! Откройте IT AM.Bot → «Управление», чтобы создать мероприятие.';
  if(job.kind==='rejected') return 'Заявка организатора отклонена. Подать её повторно можно в профиле IT AM.Bot.';
  const when = (job.date??'').split('-').reverse().join('.') + ', ' + job.time + ' МСК';
  switch (job.kind) {
    case 'registration': return 'Вы записаны на «' + job.title + '».\n' + when + ' · ' + job.location;
    case 'reminder': return 'Напоминание о мероприятии «' + job.title + '».\nНачало ' + when + ' · ' + job.location;
    case 'checkin': return 'Вы отмечены на мероприятии «' + job.title + '». Посещение сохранено в профиле.';
  }
}

export class Queue {
  constructor(private apiUrl: string, private serviceToken: string) {}
  private async post(path: string, body: object) {
    const response = await fetch(this.apiUrl + '/internal/notifications/' + path, {
      method: 'POST', headers: {Authorization:'Bearer ' + this.serviceToken, 'Content-Type':'application/json'},
      body: JSON.stringify(body), signal: AbortSignal.timeout(6000), redirect:'error'
    });
    if (!response.ok) throw new Error('Очередь API: HTTP ' + response.status);
    return response;
  }
  async claim(): Promise<Job | undefined> {
    const response = await this.post('claim', {limit:1});
    return z.array(jobSchema).max(1).parse(await response.json())[0];
  }
  async ack(job: Job) {
    await this.post(job.id + '/ack', {lease:job.lease});
  }
  async failed(job: Job, retryAfter: number | null) {
    await this.post(job.id + '/failure', {lease:job.lease, retryAfter});
  }
}
