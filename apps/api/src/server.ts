import { app } from './app';
import { db, host, demo } from './db';

const port = Number(process.env.PORT || 3001);
const server = app.listen(port,host,(error?: Error) => {
  if (error) {
    console.error('Ошибка запуска API:', error.message);
    db.close();
    process.exitCode = 1;
    return;
  }
  console.log('IT AM.Bot API — http://' + host + ':' + port + '/api/health' + (demo ? ' (деморежим)' : ''));
});
function shutdown() {
  server.close(() => db.close());
}
process.once('SIGINT',shutdown);
process.once('SIGTERM',shutdown);
