import { setTimeout as sleep } from 'node:timers/promises';
import { Queue, message } from './queue';

export class DeliveryError extends Error {
  constructor(public retryAfter: number | null, public pauseQueue = false) { super('Telegram отклонил сообщение'); }
}
export type Send = (chatId: number, text: string) => Promise<unknown>;

// Возвращаем задержку перед следующим опросом. Одновременно резервируем только одно задание.
export async function deliverNext(queue: Queue, send: Send) {
  const job = await queue.claim();
  if (!job) return 3000;
  try {
    await send(job.telegramId, message(job));
  } catch (error) {
    const failure = error instanceof DeliveryError ? error : new DeliveryError(60);
    await queue.failed(job, failure.retryAfter);
    console.warn('Уведомление', job.id, failure.retryAfter === null ? 'недоставимо' : 'отложено');
    return failure.pauseQueue ? (failure.retryAfter ?? 60) * 1000 : 0;
  }
  await queue.ack(job);
  return 0;
}

export async function runWorker(queue: Queue, send: Send, signal: AbortSignal) {
  while (!signal.aborted) {
    let delay = 10000;
    try {
      delay = await deliverNext(queue, send);
    } catch (error) {
      console.warn('Ошибка очереди.', error instanceof Error ? error.message : 'Повтор через 10 секунд');
    }
    if (delay > 0) {
      try { await sleep(delay, undefined, {signal}); }
      catch (error) { if (!signal.aborted) throw error; }
    }
  }
}
