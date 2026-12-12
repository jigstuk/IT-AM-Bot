import { GrammyError } from 'grammy';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { config } from './config';
import { createBot } from './start';
import { Queue } from './queue';
import { DeliveryError, runWorker, type Send } from './notifications';

async function main() {
  const {token, serviceToken, appUrl, apiUrl} = config();
  const bot = createBot(token, process.env.PINGGY_DEMO === 'true' ? () => {
    try {
      const {url, expiresAt} = JSON.parse(readFileSync(resolve(__dirname,'../../../work/telegram-url.json'),'utf8'));
      if (typeof url === 'string' && /^https:\/\/[a-z0-9-]+\.run\.pinggy-free\.link$/.test(url) && expiresAt > Date.now()) return url;
    } catch { /* Пока туннель не запущен, /start показывает приветствие. */ }
    return undefined;
  } : appUrl);
  const controller = new AbortController();
  const stop = () => {
    controller.abort();
    if (bot.isRunning()) void bot.stop().catch(() => {});
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  const send: Send = async (chatId, text) => {
    try {
      await bot.api.sendMessage(chatId, text);
    } catch (error) {
      if (error instanceof GrammyError) {
        if (error.error_code === 429) throw new DeliveryError(Math.max(1,error.parameters.retry_after ?? 60), true);
        if (error.error_code === 403 || (error.error_code === 400 && /chat not found|deactivated/i.test(error.description))) {
          throw new DeliveryError(null);
        }
      }
      throw error;
    }
  };
  bot.catch(err => console.error('Ошибка обработки команды Telegram', err.error instanceof GrammyError ? err.error.error_code : ''));
  let worker: Promise<void> | undefined;
  try {
    await bot.start({allowed_updates:['message'], onStart(info) {
      console.log('IT AM.Bot запущен: @' + info.username);
      if (!appUrl && process.env.PINGGY_DEMO!=='true') console.log('Для кнопки каталога укажите MINI_APP_URL в .env');
      if (controller.signal.aborted) { stop(); return; }
      worker = runWorker(new Queue(apiUrl,serviceToken),send,controller.signal);
    }});
  } finally {
    controller.abort();
    await worker;
    process.off('SIGINT',stop);
    process.off('SIGTERM',stop);
  }
}
main().catch(error => {
  // Сообщения сетевых библиотек могут включать URL с токеном.
  const reason = error instanceof GrammyError ? 'Telegram HTTP ' + error.error_code :
    error instanceof Error && /^(Заполните|Задайте|Для MINI_APP_URL|Проверьте BOT_API_BASE_URL)/.test(error.message) ?
      error.message : 'Проверьте подключение к Telegram и настройки .env';
  console.error('Бот остановлен.',reason);
  process.exitCode = 1;
});
