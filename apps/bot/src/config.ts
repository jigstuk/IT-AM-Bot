import { resolve } from 'node:path';
import dotenv from 'dotenv';

export function config() {
  dotenv.config({path: resolve(__dirname, '../../../.env'), quiet: true});
  const token = process.env.BOT_TOKEN?.trim();
  const serviceToken = process.env.BOT_SERVICE_TOKEN?.trim();
  if (!token) throw new Error('Заполните BOT_TOKEN от @BotFather в корневом .env');
  if (!serviceToken) throw new Error('Задайте общий BOT_SERVICE_TOKEN для API и бота');
  const appUrl = process.env.MINI_APP_URL?.trim() || undefined;
  if (appUrl && new URL(appUrl).protocol !== 'https:') throw new Error('Для MINI_APP_URL нужен HTTPS-адрес фронтенда');
  const apiUrl = process.env.BOT_API_BASE_URL?.trim() || 'http://127.0.0.1:' + (process.env.PORT || '3001') + '/api';
  const base = new URL(apiUrl);
  if (!['http:','https:'].includes(base.protocol) || base.search || base.hash || base.username || base.password)
    throw new Error('Проверьте BOT_API_BASE_URL в .env');
  return {token, serviceToken, appUrl, apiUrl:apiUrl.replace(/\/+$/, '')};
}
