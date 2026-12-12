// Отдельный процесс для показа. Никогда не загружаем настройки рабочего приложения.
Object.assign(process.env,{
  ITAM_JURY:'1', DATABASE_PATH:':memory:', DEMO_MODE:'true',
  NODE_ENV:'production', HOST:'127.0.0.1',
  BOT_TOKEN:'', BOT_SERVICE_TOKEN:'', ORGANIZER_TELEGRAM_IDS:''
});
const {app}=require('./apps/api/dist/app.js');
if(require.main===module){
  const host=process.env.JURY_HOST||'127.0.0.1';
  const port=Number(process.env.PORT||3200);
  if(!['127.0.0.1','0.0.0.0'].includes(host)||!Number.isInteger(port)||port<1||port>65535)
    throw Error('Проверьте JURY_HOST и PORT');
  const server=app.listen(port,host,()=>console.log('IT AM.Bot · Демо для жюри — http://'+host+':'+port+'/'));
  const stop=()=>server.close();
  process.once('SIGINT',stop);
  process.once('SIGTERM',stop);
}
module.exports=app;
