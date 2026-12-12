// Изолированная репетиция. Не обращаемся к основной БД и боту.
Object.assign(process.env,{
  NODE_ENV:'development', HOST:'127.0.0.1', DEMO_MODE:'true',
  DATABASE_PATH:':memory:', BOT_TOKEN:'', BOT_SERVICE_TOKEN:''
});
const {app}=require('./apps/api/dist/app.js');
const {db,host}=require('./apps/api/dist/db.js');

function start(port){
  const server=app.listen(port,host,error=>{
    if(error){
      if(error.code==='EADDRINUSE' && port<3199) return start(port+1);
      console.error('Ошибка запуска демо:',error.message);
      db.close();
      process.exitCode=1;
      return;
    }
    console.log('IT AM.Bot — http://'+host+':'+port+'/#/today');
    console.log('Оставьте окно открытым. При остановке демо временные данные исчезнут.');
    const stop=()=>server.close(()=>db.close());
    process.once('SIGINT',stop);
    process.once('SIGTERM',stop);
  });
}
start(3190);
