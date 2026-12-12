const test=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const app=require('./start-jury.cjs');

test('Жюри: изоляция, смена ролей, заявки, запрет внешних интеграций и сброс',async t=>{
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const base='http://127.0.0.1:'+server.address().port;
  const html=await (await fetch(base)).text();
  assert.match(html,/data-jury="true"/);
  assert.doesNotMatch(html,/telegram.org|fonts.googleapis/);
  function client(){
    return {
      visit:'',token:'',
      async call(path,method='GET',body,status=200){
        const headers={'Content-Type':'application/json','X-Visit':this.visit,Authorization:'Bearer '+this.token};
        const res=await fetch(base+'/api'+path,{method,headers,body:JSON.stringify(body)});
        assert.equal(res.status,status,path);
        if(status!==200)return;
        if(path==='/auth/demo')this.visit=res.headers.get('x-visit');
        return res.json();
      },
      async login(role='student'){
        const s=await this.call('/auth/demo','POST',{role});
        this.token=s.token;
        return s.user;
      }
    };
  }
  const a=client(),b=client();
  await Promise.all([a.login(),b.login()]);
  assert.ok(a.visit&&b.visit&&a.visit!==b.visit);
  const old=b.token;
  b.token=a.token;
  await b.call('/profile','GET',undefined,401);
  b.token=old;
  await a.call('/auth/telegram','POST',{},404);
  await a.call('/internal/notifications/claim','POST',{},404);
  await a.call('/portfolio/search?login=octocat','GET',undefined,403);
  assert.equal((await a.call('/portfolio/example')).id,0);
  await a.call('/access/request','POST',{club:'IT',position:'Куратор',plans:'Митап'},201);
  await Promise.all([a.call('/room/rgb','PUT'),b.call('/room/plant','PUT')]);
  await a.login();
  assert.equal((await a.call('/profile/stats')).balance,200);
  assert.equal((await b.call('/profile/stats')).balance,250);
  await Promise.all([a.login('admin'),b.login('admin')]);
  assert.equal((await a.call('/access/admin')).requests.length,1);
  assert.equal((await b.call('/access/admin')).requests.length,0);
  await a.call('/visit','DELETE',undefined,204);
  await a.call('/access/admin','GET',undefined,401);
  await Promise.all([a.login(),b.login()]);
  assert.equal((await a.call('/room')).balance,300);
  assert.equal((await b.call('/room')).balance,250);
});
