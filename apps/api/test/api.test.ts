import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createHmac } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import {readFileSync} from 'node:fs';
import Database from 'better-sqlite3';

test('Публичные ID: перенос, совпадение случайных кодов и смена имени',()=>{
  const db=new Database(':memory:');
  try{
    db.exec(readFileSync(__dirname+'/../db/001-initial.sql','utf8'));
    const insert=db.prepare("INSERT INTO users(telegram_id,name,role) VALUES(?,?,'student')");
    insert.run(100,'Анна');
    let calls=0;
    // У двух пользователей первая попытка выдаёт один и тот же код.
    db.function('random',()=>calls++<10?0:1);
    db.exec(readFileSync(__dirname+'/../db/011-public-id.sql','utf8'));
    insert.run(200,'Максим');
    db.exec(`UPDATE users SET name='Мария',"group"='А-1' WHERE telegram_id=100`);
    assert.deepEqual(db.prepare('SELECT public_id FROM users ORDER BY id').pluck().all(),['AM-22222','AM-33333']);
    assert.throws(()=>db.exec("UPDATE users SET public_id='AM-65432' WHERE telegram_id=100"));
  }finally{db.close()}
});

test('Комната: перенос купленных и установленных вещей',()=>{
  const db=new Database(':memory:');
  const migrate=(file:string)=>db.exec(readFileSync(__dirname+'/../db/'+file+'.sql','utf8'));
  try {
    migrate('001-initial');
    migrate('004-room');
    db.exec(`INSERT INTO users(id,telegram_id,name,role) VALUES(1,-1,'Анна','student');
      INSERT INTO room_items VALUES(1,'plant',50,1),(1,'rgb',100,0),(1,'monitor',150,1);`);
    migrate('008-room-styles');
    assert.deepEqual(db.prepare('SELECT item FROM room_slots WHERE style=? ORDER BY item').pluck().all('casual'),['monitor','plant']);
    assert.equal(db.prepare('SELECT SUM(price) FROM room_items').pluck().get(),300);
    assert.deepEqual(db.pragma('foreign_key_check'),[]);
  } finally {db.close()}
});

test('API: запись, чекин, права и задания для бота',async () => {
  Object.assign(process.env,{NODE_ENV:'test',DEMO_MODE:'true',HOST:'127.0.0.1',DATABASE_PATH:':memory:',
    BOT_TOKEN:'test-token',BOT_SERVICE_TOKEN:'test-service',ORGANIZER_TELEGRAM_IDS:''});
  const {app} = await import('../src/app.js');
  const {db} = await import('../src/db.js');
  const server = app.listen(0,'127.0.0.1');
  await once(server,'listening');
  try {
    const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/api';
    async function call(path:string,method='GET',token='',body?:unknown,status=200) {
      const r = await fetch(base+path,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
        body:body===undefined ? undefined : JSON.stringify(body)});
      const text = await r.text();
      assert.equal(r.status,status,path+' '+text);
      return text ? JSON.parse(text) : null;
    }
    const origin = new URL(base).origin;
    for (const [requestOrigin, expectedStatus] of [[origin, 200], ['https://example.com', 403]] as const) {
      const response = await fetch(base+'/auth/demo',{
        method:'POST',
        headers:{'Content-Type':'application/json',Origin:requestOrigin},
        body:JSON.stringify({role:'organizer'})
      });
      assert.equal(response.status,expectedStatus);
      const result = await response.json();
      if (response.ok) assert.equal(result.user.role,'organizer');
    }
    const {token:student} = await call('/auth/demo','POST','',{role:'student'});
    const {token:org} = await call('/auth/demo','POST','',{role:'organizer'});
    const {token:opponent} = await call('/auth/demo','POST','',{role:'opponent'});
    const directory=await call('/people','GET',opponent);
    const ids=directory.map((p:{publicId:string})=>p.publicId);
    assert.equal(new Set(ids).size,directory.length);
    for (const code of ids) assert.match(code,/^AM-[A-Z0-9]{5}$/);
    const anna=(await call('/profile','GET',student)).user;
    assert.equal(directory.find((p:{id:number})=>p.id===anna.id).publicId,anna.publicId);
    await call('/profile','PATCH',student,{group:'Новая группа'});
    assert.equal((await call('/people/'+anna.id,'GET',opponent)).user.publicId,anna.publicId);
    const shelf='/portfolio/shelf';
    await call(shelf,'GET',org,undefined,403);
    const example=await call('/portfolio/example','GET',student);
    await call(shelf,'PUT',student,{profileId:0,name:example.repos[0].name});
    assert.equal((await call('/room','GET',student)).project.name,'campus-map');
    assert.equal((await call('/room','GET',opponent)).project,null);
    const originalFetch=globalThis.fetch;
    try {
      globalThis.fetch=async (url,options)=>{
        if (!String(url).startsWith('https://api.github.com/')) return originalFetch(url,options);
        const repo={name:'first',description:null,language:null,stargazers_count:3,private:false};
        return Response.json(String(url).includes('/repos?')?[repo,{...repo,name:'hidden',private:true}]:
          {id:123,login:'coder',name:null,bio:null});
      };
      const found=await call('/portfolio/search?login=coder','GET',student);
      assert.equal(found.repos.length,1);
      await call('/portfolio','PUT',student,{login:'coder',selected:['first']});
      await call(shelf,'PUT',student,{profileId:123,name:'hidden'},409);
      await call(shelf,'PUT',opponent,{profileId:123,name:'first'},409);
      await call(shelf,'PUT',student,{profileId:123,name:'first',stargazers_count:999});
      const pinned=await call(shelf,'GET',student);
      assert.equal(pinned.stargazers_count,3);
      assert.deepEqual((await call('/room','GET',student)).project,pinned);
      await call('/portfolio','PUT',student,{login:'coder',selected:[]});
      assert.equal(await call(shelf,'GET',student),null);
      await call(shelf,'PUT',student,{profileId:0,name:'study-buddy'});
      assert.equal((await call('/portfolio','GET',student)).login,'coder');
      await call(shelf,'DELETE',student,undefined,204);
      assert.equal((await call('/room','GET',student)).project,null);
    } finally {globalThis.fetch=originalFetch}
    const track={title:'Выходной',artist:'Группа',url:'https://example.org/song'};
    const readTrack=async (token:string)=>(await call('/profile','GET',token)).soundtrack;
    await call('/profile/soundtrack','PUT',student,{...track,title:' Выходной '});
    for(const invalid of [{artist:' '},{title:''},{url:'javascript:alert(1)'},{url:'ошибка'}])
      await call('/profile/soundtrack','PUT',student,{...track,...invalid},400);
    assert.deepEqual(await readTrack(student),track);
    assert.equal(await readTrack(opponent),null);
    await call('/profile/soundtrack','PUT',student,{title:'Ночь',artist:'Дуэт'});
    assert.deepEqual(await readTrack(student),{title:'Ночь',artist:'Дуэт',url:''});
    await call('/battle','GET',org,undefined,403);
    const invite = await call('/battle','POST',student,{action:'invite',previous:0});
    const round = invite.battle.id;
    await call('/battle','POST',student,{action:'accept',id:round},403);
    const started = await call('/battle','POST',opponent,{action:'accept',id:round});
    assert.equal(started.remaining,60000);
    await call('/battle','POST',opponent,{action:'answer',id:round,answer:'9'});
    const win = {action:'answer',id:round,answer:'10'};
    await Promise.all([call('/battle','POST',student,win),call('/battle','POST',student,win)]);
    assert.equal((await call('/battle','GET',student)).balance,100);
    assert.equal((await call('/battle','GET',opponent)).balance,0);
    const next = await call('/battle','POST',student,{action:'invite',previous:round});
    await call('/battle','POST',opponent,{action:'accept',id:next.battle.id});
    db.prepare('UPDATE battles SET deadline=0 WHERE id=?').run(next.battle.id);
    const late = await call('/battle','POST',student,{...win,id:next.battle.id});
    assert.equal(late.battle.state,'finished');
    assert.equal(late.battle.winner,null);
    assert.equal(late.balance,100);
    const python=await call('/auth/demo','POST','',{role:'mentorPython'});
    const ux=await call('/auth/demo','POST','',{role:'mentorUX'});
    const accounts=await Promise.all([student,opponent,org,python.token,ux.token].map(async token=>({
      token,id:(await call('/profile','GET',token)).user.id
    })));
    for (const [i,account] of accounts.entries()) {
      const target=accounts[(i+1)%accounts.length];
      await call('/people/'+account.id+'/follow','PUT',account.token,undefined,400);
      const path='/people/'+target.id+'/follow';
      for (const result of await Promise.all([1,2].map(()=>call(path,'PUT',account.token)))) {
        assert.equal(result.followers,1);
        assert.equal(result.subscribed,true);
      }
    }
    for (const [i,account] of accounts.entries()) {
      const {id,token}=account;
      const own=await call('/people/'+id,'GET',token);
      assert.deepEqual(own.connections,{followers:1,following:1,subscribed:false});
      for(const field of ['visits','achievements','username','telegram_id']) {
        assert.ok(!(field in own) && !(field in own.user));
      }
      for(const kind of ['followers','following']){
        const list=await call('/profile/connections/'+kind,'GET',token);
        assert.equal(list.length,1);
        assert.equal(list[0].id,accounts[(i+(kind==='followers'?4:1))%5].id);
      }
    }
    for(const [i,account] of accounts.entries()){
      const path='/people/'+accounts[(i+1)%5].id+'/follow';
      for(const result of await Promise.all([1,2].map(()=>call(path,'DELETE',account.token)))){
        assert.equal(result.followers,0);
        assert.equal(result.subscribed,false);
      }
    }
    for(const {id,token} of accounts){
      assert.deepEqual((await call('/people/'+id,'GET',token)).connections,{followers:0,following:0,subscribed:false});
    }
    assert.equal(python.user.role,'mentor');
    for (const token of [org,student]) await call('/mentor/courses','GET',token,undefined,403);
    for (const path of ['/battle','/profile/stats','/room']) await call(path,'GET',python.token,undefined,403);
    const group=await call('/mentor/courses','GET',ux.token);
    const other=await call('/mentor/courses?user_id='+ux.user.id, 'GET',python.token);
    assert.equal(group.length,1);
    assert.equal(other.length,1);
    assert.notEqual(group[0].id,other[0].id);
    assert.deepEqual([other[0].enrolled,other[0].completed,other[0].percent],[4,3,75]);
    assert.deepEqual([group[0].enrolled,group[0].completed,group[0].percent],[3,1,33]);
    await call('/courses/'+group[0].id+'/enrollment','PUT',student);
    assert.deepEqual(await call('/mentor/courses','GET',ux.token),[{...group[0],enrolled:4,percent:25}]);
    assert.deepEqual(await call('/profile/stats','GET',student),{completed:1,visits:1,played:2,wins:1,balance:100});
    const rank=async(token:string,category='overall')=>call('/ranking?category='+category,'GET',token);
    await call('/ranking?category=bad','GET',student,undefined,400);
    assert.equal((await rank(org)).mine,null);
    assert.equal((await rank(ux.token)).mine,null);
    const overall=await rank(student);
    assert.equal(overall.mine.score,300);
    assert.equal((await rank(student,'wins')).mine.score,1);
    assert.equal((await rank(student,'courses')).mine.score,1);
    const attendance=await rank(student,'visits');
    assert.equal(attendance.mine.score,1);
    assert.equal(attendance.rows[0].place,1);
    assert.equal(attendance.rows[1].place,1);
    assert.equal(attendance.rows[2].place,3);
    assert.deepEqual(Object.keys(overall.mine).sort(),['id','name','place','score']);
    assert.deepEqual(await call('/ranking?mine=1','GET',student),{mine:overall.mine,rows:[]});
    await call('/room','GET',org,undefined,403);
    await call('/room/monitor','PUT',student,undefined,409);
    await call('/room/rgb','PATCH',opponent,{equipped:true},409);
    await Promise.all([call('/room/rgb','PUT',student),call('/room/rgb','PUT',student)]);
    const room = await call('/room','GET',student);
    assert.equal(room.balance,0);
    assert.equal((await rank(student)).mine.score,300);
    assert.equal((await call('/profile/stats','GET',student)).balance,0);
    assert.equal(room.items.find((item:{id:string})=>item.id==='rgb').equipped,true);
    assert.equal((await call('/battle','GET',student)).balance,0);
    await call('/room/plant','PUT',student,undefined,409);
    await call('/room/rgb','PATCH',student,{equipped:false});
    assert.equal((await call('/room/rgb','PATCH',student,{equipped:true})).balance,0);
    const ageRoom=(telegramId:number)=>db.prepare(`UPDATE rooms SET cared_at=unixepoch()-604800
      WHERE user_id=(SELECT id FROM users WHERE telegram_id=?)`).run(telegramId);
    const equipped=(data:typeof room)=>data.items.filter((i:{equipped:boolean})=>i.equipped).map((i:{id:string})=>i.id);
    await call('/room','GET',opponent);
    ageRoom(-3);
    assert.equal((await call('/room','GET',opponent)).remaining,0);
    await call('/room/care','POST',opponent,undefined,409);
    ageRoom(-1);
    assert.equal((await call('/room/rgb','PUT',student)).remaining,0);
    await call('/room/style','PUT',student,{style:'invalid'},400);
    assert.deepEqual(equipped(await call('/room/style','PUT',student,{style:'cyber'})),[]);
    assert.equal((await call('/room/rgb','PATCH',student,{equipped:true})).remaining,0);
    // Увеличиваем тестовую награду, чтобы проверить покупки во всех слотах.
    db.prepare('UPDATE battle_rewards SET coins=1000 WHERE battle_id=?').run(round);
    const cleaned=await Promise.all([call('/room/care','POST',student),call('/room/care','POST',student)]);
    for (const result of cleaned) {
      assert.equal(result.balance,875);
      assert.ok(result.remaining>604790);
      assert.deepEqual(equipped(result),['rgb']);
    }
    assert.equal((await call('/profile/stats','GET',student)).balance,875);
    ageRoom(-1);
    for(const id of ['lamp','plant','crystal','monitor','wide']){
      assert.ok((await call('/room/'+id,'PUT',student)).remaining>604790);
    }
    const cyber=await call('/room','GET',student);
    assert.equal(cyber.style,'cyber');
    assert.deepEqual(equipped(cyber),['crystal','lamp','wide']);
    const guestView=await call('/people/'+accounts[0].id,'GET',opponent);
    assert.equal(guestView.room.style,'cyber');
    assert.deepEqual(equipped(guestView.room),['crystal','lamp','wide']);
    assert.equal(guestView.room.items.length,3);
    assert.equal(guestView.soundtrack.title,'Ночь');
    await call('/people/'+accounts[0].id+'/room','PUT',opponent,{style:'casual'},404);
    assert.equal(cyber.balance,300);
    assert.deepEqual(equipped(await call('/room/style','PUT',student,{style:'casual'})),['rgb']);
    assert.deepEqual(equipped(await call('/room/style','PUT',student,{style:'cyber'})),['crystal','lamp','wide']);
    assert.equal((await call('/events','GET',student)).length,10);
    assert.equal((await call('/events?period=today','GET',student)).length,4);
    assert.equal((await call('/courses','GET',student)).filter((c:{kind:string})=>c.kind==='course').length,3);
    await call('/courses/1/enrollment','PUT',student);
    await call('/profile/achievements','POST',student,{title:'Хакатон',evidence:'Диплом'},201);
    const date = new Date(Date.now()+3*86400000).toISOString().slice(0,10);
    const event = {title:'Тест',description:'Демо',type:'Практикум',date,time:'16:00',location:'Б-101',requiresRegistration:true};
    await call('/events','POST',student,event,403);
    const {id} = await call('/events','POST',org,{...event,speakers:['Илья Орлов']},201);
    const path = '/events/'+id;
    const signup = path+'/registration';
    await call(signup,'PUT',student);
    await call(signup,'DELETE',student,undefined,204);
    assert.equal((await call(path,'GET',student)).registered,false);
    await call(signup,'PUT',student);
    await call(signup,'PUT',student);
    await call(path+'/qr','POST',student,undefined,403);
    const first = await call(path+'/qr','POST',org);
    const second = await call(path+'/qr','POST',org);
    assert.match(second.image,/^data:image\/png;base64,/);
    await call(path+'/checkin','POST',student,{payload:first.payload},422);
    assert.equal((await call('/room','GET',student)).balance,300);
    assert.equal((await call(path+'/checkin','POST',student,{code:second.code})).reward,50);
    assert.equal((await call(path+'/checkin','POST',student,{payload:second.payload})).reward,0);
    assert.equal((await call('/room','GET',student)).balance,350);
    const roster='/mentor/courses/'+group[0].id+'/students';
    const finish=roster+'/'+anna.id+'/completion';
    for(const unauthorized of [student,python.token,org]){
      await call(roster,'GET',unauthorized,undefined,403);
      await call(finish,'PUT',unauthorized,undefined,403);
    }
    await call(roster+'/'+ux.user.id+'/completion','PUT',ux.token,undefined,403);
    await call(roster+'/99999/completion','PUT',ux.token,undefined,404);
    assert.equal((await call(roster,'GET',ux.token)).length,4);
    assert.equal((await call(finish,'PUT',ux.token)).reward,150);
    assert.equal((await call(finish,'PUT',ux.token)).reward,0);
    assert.equal((await call('/mentor/courses','GET',ux.token))[0].percent,50);
    const cup='cup-'+group[0].id;
    const earned=await call('/room','GET',student);
    assert.equal(earned.balance,500);
    assert.ok(equipped(earned).includes(cup));
    assert.ok(equipped((await call('/people/'+anna.id,'GET',opponent)).room).includes(cup));
    await call('/room/'+cup,'PUT',student,undefined,409);
    await call('/room/'+cup,'PATCH',opponent,{equipped:true},404);
    assert.ok(!equipped(await call('/room/'+cup,'PATCH',student,{equipped:false})).includes(cup));
    assert.ok(equipped(await call('/room/'+cup,'PATCH',student,{equipped:true})).includes(cup));
    assert.equal((await call('/profile/stats','GET',student)).balance,500);
    assert.equal((await call('/profile/stats','GET',student)).visits,2);
    const stats = await call(path+'/participants','GET',org);
    assert.equal(stats.registered,1);
    assert.equal(stats.checkedIn,1);
    assert.equal(stats.attendanceRate,1);
    assert.equal((await call('/profile','GET',student)).visits[0].eventId,id);
    await call(signup,'DELETE',student,undefined,409);

    const owner=await call('/auth/demo','POST','',{role:'admin'});
    const request={club:'IT',position:'Куратор',plans:'Митапы'};
    await call('/access/admin','GET',student,undefined,403);
    await call('/access/users/'+anna.id,'PUT',student,{level:'admin'},403);
    await call('/access/request','POST',student,request,201);
    await call('/access/request','POST',student,request,409);
    const panel=()=>call('/access/admin','GET',owner.token);
    const assign='/access/courses/'+group[0].id+'/mentor';
    const replacement={publicId:python.user.publicId.toLowerCase()};
    await call(assign,'PUT',student,replacement,403);
    await call(assign,'PUT',owner.token,{publicId:owner.user.publicId},403);
    await call(assign,'PUT',owner.token,replacement,204);
    await call(roster,'GET',ux.token,undefined,403);
    await call(finish,'PUT',ux.token,undefined,403);
    assert.equal((await call('/mentor/courses','GET',python.token)).find((c:any)=>c.id===group[0].id).percent,50);
    assert.equal((await call(finish,'PUT',python.token)).reward,0);
    assert.equal((await panel()).courses.find((c:any)=>c.id===group[0].id).publicId,python.user.publicId);
    await call(assign,'PUT',owner.token,{publicId:ux.user.publicId},204);
    const review='/access/requests/'+(await panel()).requests[0].id;
    await call(review,'POST',owner.token,{status:'rejected'},204);
    await call(review,'POST',owner.token,{status:'approved'},409);
    await call('/access/request','POST',student,request,201);
    await call('/access/requests/'+(await panel()).requests[0].id,'POST',owner.token,{status:'approved'},204);
    const again=await call('/auth/demo','POST','',{role:'student'});
    assert.equal(again.user.access,'organizer');
    await call('/room','GET',again.token);
    await call(path+'/participants','GET',student,undefined,403);
    const report='/events/analytics';
    await call(report,'GET',opponent,undefined,403);
    await call(report+'?period=10','GET',org,undefined,400);
    assert.deepEqual((await call(report,'GET',student)).rows,[]);
    const week=await call(report+'?period=7','GET',org);
    const month=await call(report+'?period=30','GET',org);
    const all=await call(report+'?period=all','GET',org);
    assert.equal(month.rows.length,week.rows.length+1);
    assert.equal(all.rows.length,month.rows.length+1);
    assert.equal(week.rows.find((r:{title:string})=>r.title==='Основы Python').visits,5);
    assert.equal(week.people.returning,3);
    assert.ok(week.upcoming>=3);
    assert.equal(week.groups.find((g:{name:string})=>g.name==='БПМ-24-2').visits,4);
    const own=await call('/events','POST',student,event,201);
    await call('/events/'+own.id+'/participants','GET',owner.token);
    await call('/events/'+own.id,'PATCH',student,{date:'2020-01-02'});
    const ownReport=await call(report+'?period=all','GET',student);
    assert.deepEqual(ownReport.rows.map((r:{id:number})=>r.id),[own.id]);
    assert.equal((await call(report+'?period=all','GET',owner.token)).rows.length,all.rows.length+1);
    await call('/events/'+own.id+'/participants','GET',org,undefined,403);
    await call('/access/users/'+anna.id,'PUT',owner.token,{level:'admin'},204);
    await call('/access/admin','GET',student);
    await call(assign,'PUT',student,replacement,403);
    await call('/access/users/'+owner.user.id,'PUT',student,{level:'none'},403);
    await call('/access/users/'+anna.id,'PUT',student,{level:'none'},403);
    const submission='/profile/achievements';
    const pendingAchievement=(await panel()).achievements.find((a:{title:string})=>a.title==='Хакатон');
    const reviewPath='/access/achievements/'+pendingAchievement.id;
    const approve={status:'approved',comment:'Проверено по диплому'};
    await call(reviewPath,'PUT',student,approve,403);
    await call(reviewPath,'PUT',org,approve,403);
    await call(submission,'POST',student,{title:'Хакатон',evidence:'Диплом'},409);
    assert.deepEqual((await call('/people/'+anna.id,'GET',opponent)).approvedTitles,[]);
    const moderation=await call(reviewPath,'PUT',owner.token,approve);
    assert.equal(moderation.reward,75);
    await call(reviewPath,'PUT',owner.token,approve,409);
    await call(submission,'POST',student,{title:'Хакатон',evidence:'Диплом'},409);
    assert.equal((await call('/room','GET',student)).balance,575);
    assert.equal((await rank(student)).mine.score,575);
    const visible=await call('/people/'+anna.id,'GET',opponent);
    assert.deepEqual(visible.approvedTitles,['Хакатон']);
    assert.ok(!JSON.stringify(visible).includes(approve.comment));
    assert.ok(!JSON.stringify(visible).includes('Диплом'));
    const requestAgain={title:'Доклад',evidence:'Программа'};
    const talk=await call(submission,'POST',opponent,requestAgain,201);
    const talkPath='/access/achievements/'+talk.id;
    await call(talkPath,'PUT',student,{status:'rejected',comment:' '},400);
    const before=(await call('/room','GET',opponent)).balance;
    await call(talkPath,'PUT',student,{status:'rejected',comment:'Нет даты'},200);
    assert.equal((await call('/profile','GET',opponent)).achievements[0].comment,'Нет даты');
    assert.equal((await call('/room','GET',opponent)).balance,before);
    const againTalk=await call(submission,'POST',opponent,requestAgain,201);
    const actions=await Promise.all([student,owner.token].map(token=>fetch(base+'/access/achievements/'+againTalk.id,{
      method:'PUT',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(approve)
    })));
    assert.deepEqual(actions.map(r=>r.status).sort(),[200,409]);
    assert.equal((await call('/room','GET',opponent)).balance,before+75);
    await call('/access/users/'+own.organizerId,'PUT',owner.token,{level:'none'},204);
    await call('/events/'+own.id+'/qr','POST',student,undefined,403);
    await call('/access/admin','GET',student,undefined,403);

    const data = new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:1234,first_name:'Тест'})});
    const key = createHmac('sha256','WebAppData').update('test-token').digest();
    const signature = createHmac('sha256',key).update(Array.from(data,([k,v])=>k+'='+v).join('\n')).digest('hex');
    await call('/auth/telegram','POST','',{initData:data.toString()},401);
    data.set('hash',signature);
    const {token:real} = await call('/auth/telegram','POST','',{initData:data.toString()});
    assert.match((await call('/profile','GET',real)).user.publicId,/^AM-[A-Z0-9]{5}$/);
    assert.deepEqual((await rank(real)).rows,[]);
    assert.equal((await rank(real)).mine.place,null);
    const privateEntry=await call(submission,'POST',real,{title:'Проект',evidence:'Документ'},201);
    await call('/access/achievements/'+privateEntry.id,'PUT',owner.token,approve,404);
    assert.equal((await panel()).achievements.length,0);
    const realId=(await call('/profile','GET',real)).user.id;
    await call('/access/users/'+realId,'PUT',owner.token,{level:'admin'},404);
    await call('/access/request','POST',real,request,201);
    assert.equal((await panel()).requests.length,0);
    const manager=db.prepare("INSERT INTO users(telegram_id,name,role) VALUES(777,'Manager','student')").run().lastInsertRowid;
    db.prepare("INSERT INTO access_roles VALUES(?,'owner')").run(manager);
    const managerData=new URLSearchParams({auth_date:data.get('auth_date')!,user:JSON.stringify({id:777,first_name:'Manager'})});
    managerData.set('hash',createHmac('sha256',key).update(Array.from(managerData,([k,v])=>k+'='+v).join('\n')).digest('hex'));
    const managerSession=await call('/auth/telegram','POST','',{initData:managerData.toString()});
    const pending=(await call('/access/admin','GET',managerSession.token)).requests[0];
    await call('/access/requests/'+pending.id,'POST',managerSession.token,{status:'approved'},204);
    assert.equal((await call('/auth/telegram','POST','',{initData:data.toString()})).user.access,'organizer');
    const practice = await call('/battle','POST',real,{action:'invite',previous:0});
    assert.equal(practice.practice,true);
    assert.equal(practice.battle.state,'playing');
    const answer = {action:'answer',id:practice.battle.id,answer:'10'};
    assert.equal((await call('/battle','POST',real,answer)).balance,100);
    assert.equal((await call('/battle','POST',real,answer)).balance,100);
    assert.equal((await call('/room/rgb','PUT',real)).balance,0);
    assert.equal((await call('/battle','GET',student)).battle.id,next.battle.id);
    await call(signup,'PUT',real);
    assert.equal((await call(path+'/checkin','POST',real,{payload:second.payload})).reward,50);
    assert.equal((await call('/room','GET',real)).balance,50);
    const thirdData=new URLSearchParams({auth_date:data.get('auth_date')!,user:JSON.stringify({id:888,first_name:'Третий'})});
    thirdData.set('hash',createHmac('sha256',key).update(Array.from(thirdData,([k,v])=>k+'='+v).join('\n')).digest('hex'));
    const third=await call('/auth/telegram','POST','',{initData:thirdData.toString()});
    const rival=managerSession.token;
    const direct={action:'invite',target:managerSession.user.id,previous:practice.battle.id};
    assert.equal((await call('/people/'+realId,'GET',rival)).canChallenge,true);
    assert.equal((await call('/people/'+anna.id,'GET',rival)).canChallenge,false);
    await call('/battle','POST',real,{...direct,target:realId},400);
    await call('/battle','POST',real,{...direct,target:anna.id},403);
    await call('/battle','POST',student,{...direct,previous:next.battle.id,target:ux.user.id},403);
    const incoming=await call('/battle','POST',real,direct);
    const duel=incoming.battle.id;
    assert.equal(incoming.practice,false);
    assert.equal(incoming.task,undefined);
    assert.equal((await call('/battle','POST',real,direct)).battle.id,duel);
    assert.equal((await call('/battle/active','GET',rival)).incoming,true);
    assert.equal((await call('/battle/active','GET',third.token)),null);
    await call('/battle','POST',third.token,{...direct,previous:0},409);
    await call('/battle','POST',third.token,{action:'accept',id:duel},409);
    await call('/battle','POST',real,{action:'decline',id:duel},403);
    await call('/battle','POST',rival,{action:'cancel',id:duel},403);
    await call('/battle','POST',rival,{action:'decline',id:duel});
    assert.equal((await call('/battle/active','GET',real)),null);
    const outbound=await call('/battle','POST',real,{...direct,previous:duel});
    await call('/battle','POST',real,{action:'cancel',id:outbound.battle.id});
    const timeout=await call('/battle','POST',real,{...direct,previous:outbound.battle.id});
    db.prepare('UPDATE battles SET deadline=1 WHERE id=?').run(timeout.battle.id);
    assert.equal((await call('/battle','POST',rival,{action:'accept',id:timeout.battle.id})).battle.state,'expired');
    const chosen=await call('/battle','POST',real,{...direct,previous:timeout.battle.id,target:third.user.id});
    const accepted=await call('/battle','POST',third.token,{action:'accept',id:chosen.battle.id});
    assert.equal(accepted.task,(await call('/battle','GET',real)).task);
    await call('/battle','POST',third.token,{action:'answer',id:chosen.battle.id,answer:'0'});
    const correct={action:'answer',id:chosen.battle.id,answer:'10'};
    await Promise.all([call('/battle','POST',real,correct),call('/battle','POST',real,correct)]);
    assert.equal((await call('/battle','GET',third.token)).battle.winner,realId);
    assert.equal((await call('/battle','GET',real)).balance,150);
    assert.equal((await rank(real,'wins')).mine.score,2);
    let previous=chosen.battle.id;
    await call('/battle','POST',real,{...direct,previous,level:'unknown'},400);
    const tasks=new Set<string>();
    for(const [level,answer] of [['easy','10'],['medium','17'],['hard','22']]){
      const pending=await call('/battle','POST',real,{...direct,previous,level});
      previous=pending.battle.id;
      assert.equal(pending.battle.level,level);
      assert.equal(pending.task,undefined);
      const game=await call('/battle','POST',rival,{action:'accept',id:previous});
      const reload=await call('/battle','GET',real);
      assert.equal(reload.task,game.task);
      assert.equal(reload.battle.level,level);
      assert.equal(reload.battle.deadline,game.battle.deadline);
      tasks.add(game.task);
      await call('/battle','POST',rival,{action:'answer',id:previous,answer:'0'});
      const result=await call('/battle','POST',real,{action:'answer',id:previous,answer});
      assert.equal(result.battle.winner,realId);
    }
    assert.equal(tasks.size,3);
    const random=await call('/battle','POST',real,{action:'invite',previous,level:'random'});
    assert.ok(['easy','medium'].includes(random.battle.level));
    assert.equal((await call('/battle','GET',real)).task,random.task);
    const edited = await call(path,'PATCH',org,{time:'17:00'});
    assert.deepEqual(edited.speakers,['Илья Орлов']);
    const jobs = await call('/internal/notifications/claim','POST','test-service');
    assert.deepEqual(jobs.map((j:{kind:string})=>j.kind),['approved','registration','checkin']);
    assert.equal((await call('/internal/notifications/claim','POST','test-service')).length,0);
    for (const job of jobs) await call('/internal/notifications/'+job.id+'/ack','POST','test-service',{lease:job.lease},204);
  } finally {
    await new Promise<void>((resolve,reject)=>server.close(err=>err ? reject(err) : resolve()));
    db.close();
  }
});
