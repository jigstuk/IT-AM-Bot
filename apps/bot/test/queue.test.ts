import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { Queue } from '../src/queue';
import { DeliveryError, deliverNext } from '../src/notifications';

test('API и бот согласуют отправку, повтор и подтверждение доставки', async () => {
  Object.assign(process.env,{NODE_ENV:'test',DEMO_MODE:'true',HOST:'127.0.0.1',DATABASE_PATH:':memory:',BOT_SERVICE_TOKEN:'test-service'});
  const {app} = await import('../../api/src/app.js');
  const {db} = await import('../../api/src/db.js');
  const server = app.listen(0,'127.0.0.1');
  await once(server,'listening');
  try {
    const queue = new Queue('http://127.0.0.1:'+(server.address() as AddressInfo).port+'/api','test-service');
    const user = db.prepare("INSERT INTO users(telegram_id,name,role) VALUES(12345,'Тест','student')").run().lastInsertRowid;
    const event = db.prepare("SELECT id,title FROM events WHERE date>date('now','+3 hours') ORDER BY date LIMIT 1").get() as {id:number;title:string};
    const insert = db.prepare('INSERT INTO notifications(user_id,event_id,kind,due_at) VALUES(?,?,?,unixepoch()+?)');
    insert.run(user,event.id,'registration',0);
    insert.run(user,event.id,'reminder',3600);
    insert.run(user,event.id,'checkin',0);
    const messages:string[] = [];
    const send = async (id:number,text:string) => { assert.equal(id,12345); messages.push(text); };
    await deliverNext(queue, send);
    assert.ok(messages[0].includes('Вы записаны на «'+event.title+'»'));
    await deliverNext(queue, async () => { throw new DeliveryError(3,true); });
    assert.equal(await queue.claim(),undefined);
    db.prepare("UPDATE notifications SET lease_until=0 WHERE kind='checkin'").run();
    await deliverNext(queue,send);
    assert.ok(messages[1].startsWith('Вы отмечены'));
    db.prepare("UPDATE notifications SET due_at=unixepoch() WHERE kind='reminder'").run();
    await deliverNext(queue,send);
    assert.ok(messages[2].includes('Напоминание'));
    assert.equal(await queue.claim(),undefined);
    assert.equal(db.prepare('SELECT count(*) FROM notifications WHERE sent_at IS NOT NULL').pluck().get(),3);
    const second = db.prepare("INSERT INTO users(telegram_id,name,role) VALUES(34567,'Тест 2','student')").run().lastInsertRowid;
    insert.run(second,event.id,'registration',0);
    await deliverNext(queue,async () => { throw new DeliveryError(null); });
    assert.equal(await queue.claim(),undefined);
    assert.equal(db.prepare('SELECT count(*) FROM notifications WHERE failed_at IS NOT NULL AND sent_at IS NULL').pluck().get(),1);
    for(const kind of ['approved','rejected']){
      db.prepare('INSERT INTO notifications(user_id,kind,due_at) VALUES(?,?,unixepoch())').run(user,kind);
      await deliverNext(queue,send);
      assert.match(messages.at(-1)!,kind==='approved'?/одобрена/:/отклонена/);
    }
  } finally {
    await new Promise<void>((resolve,reject) => server.close(err=>err ? reject(err) : resolve()));
    db.close();
  }
});
