import { Bot, InlineKeyboard } from 'grammy';

export function createBot(token: string, appUrl?: string | (() => string | undefined)) {
  const bot = new Bot(token, {client: {timeoutSeconds:40}});
  bot.command('start', async ctx => {
    if (ctx.chat.type !== 'private') {
      await ctx.reply('Откройте личный чат с @' + ctx.me.username + ' и нажмите «Старт».');
      return;
    }
    const url = typeof appUrl === 'function' ? appUrl() : appUrl;
    if (!url) {
      await ctx.reply('Добро пожаловать в IT AM.Bot! Здесь будут события, курсы и сервисы IT at MISIS. Каталог появится после подключения Mini App.');
      return;
    }
    await ctx.reply('Добро пожаловать в IT AM.Bot! Откройте каталог, чтобы выбрать событие или курс IT at MISIS.', {
      reply_markup: new InlineKeyboard().webApp('Открыть IT AM.Bot', url)
    });
  });
  return bot;
}
