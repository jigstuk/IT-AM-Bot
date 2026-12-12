import { Router } from 'express';
import { z } from 'zod';
import { db, demo, now } from './db';
import { ApiError } from './http';
import { shelfProject } from './portfolio';

const catalog = [
  {id:'plant', slot:'decor', name:'Растение', price:50},
  {id:'crystal', slot:'decor', name:'Кристалл', price:100},
  {id:'lamp', slot:'lamp', name:'Лампа «Луна»', price:75},
  {id:'rgb', slot:'lamp', name:'RGB-подсветка', price:100},
  {id:'monitor', slot:'screen', name:'Второй монитор', price:150},
  {id:'wide', slot:'screen', name:'Панорамный монитор', price:200}
];
const styles=z.enum(['casual','cyber','gothic']);
const week=7*86400;
const carePrice=25;

export function coinBalance(user:number) {
  const row = db.prepare(`SELECT
    COALESCE((SELECT SUM(coins) FROM battle_rewards WHERE user_id=@user),0)
    + COALESCE((SELECT SUM(reward) FROM checkins WHERE user_id=@user),0)
    + COALESCE((SELECT SUM(reward) FROM achievements WHERE user_id=@user),0)
    + COALESCE((SELECT SUM(reward) FROM enrollments WHERE user_id=@user),0)
    ${demo ? '+ COALESCE((SELECT coins FROM demo_credits WHERE user_id=@user),0)' : ''}
    - COALESCE((SELECT SUM(price) FROM room_items WHERE user_id=@user),0)
    - COALESCE((SELECT care_spent FROM rooms WHERE user_id=@user),0) AS balance`)
    .get({user}) as {balance:number};
  return row.balance;
}

function trophies(user:number){
  const rows=db.prepare(`SELECT c.id,c.title,e.displayed FROM enrollments e JOIN courses c ON c.id=e.course_id
    WHERE e.user_id=? AND e.reward>0 ORDER BY c.id`).all(user) as {id:number;title:string;displayed:number}[];
  return rows.map(r=>({id:'cup-'+r.id,slot:'trophy',name:'Кубок · '+r.title,owned:true,equipped:!!r.displayed,price:0}));
}
export function roomPreview(user:number) {
  const saved=db.prepare('SELECT style,cared_at FROM rooms WHERE user_id=?').get(user) as
    {style:string;cared_at:number}|undefined;
  const style=saved?.style??'casual';
  const slots=db.prepare('SELECT item FROM room_slots WHERE user_id=? AND style=?').pluck().all(user,style);
  return {style,dirty:!!saved && saved.cared_at+week<=now(),
    items:[...catalog.filter(i=>slots.includes(i.id)).map(({id,name})=>({id,name,equipped:true})),...trophies(user).filter(t=>t.equipped)]};
}

function snapshot(user:number) {
  db.prepare('INSERT OR IGNORE INTO rooms(user_id) VALUES(?)').run(user);
  const {style,cared_at}=db.prepare('SELECT style,cared_at FROM rooms WHERE user_id=?').get(user) as
    {style:string;cared_at:number};
  const owned=db.prepare(`SELECT i.item,s.slot FROM room_items i LEFT JOIN room_slots s
    ON i.user_id=s.user_id AND s.item=i.item AND s.style=? WHERE i.user_id=?`)
    .all(style,user) as {item:string;slot:string|null}[];
  const items=catalog.map(item=>{
    const purchase=owned.find(row=>row.item===item.id);
    return {...item,owned:!!purchase,equipped:!!purchase?.slot};
  });
  const remaining=Math.max(0,cared_at+week-now());
  return {style,balance:coinBalance(user),items:[...items,...trophies(user)],remaining,carePrice,project:shelfProject(user)};
}

type Action = {kind:'style';style:string}|{kind:'care'}|{kind:'item';id:string;equipped?:boolean};
const update=()=>db.transaction((user:number,action?:Action)=>{
  const room=snapshot(user);
  if (!action) return room;
  if (action.kind==='style') {
    db.prepare('UPDATE rooms SET style=? WHERE user_id=?').run(action.style,user);
  } else if (action.kind==='care') {
    if (room.remaining) return room;
    if (room.balance<carePrice) throw new ApiError(409,'Недостаточно коинов');
    db.prepare('UPDATE rooms SET care_spent=care_spent+?,cared_at=? WHERE user_id=?').run(carePrice,now(),user);
  } else {
    const item=room.items.find(entry=>entry.id===action.id);
    if (!item) throw new ApiError(404,'Предмет не найден');
    if(item.slot==='trophy'){
      if(action.equipped===undefined) throw new ApiError(409,'Кубок выдаёт ментор за курс');
      if(action.equipped) db.prepare('UPDATE enrollments SET displayed=0 WHERE user_id=? AND displayed=1').run(user);
      db.prepare('UPDATE enrollments SET displayed=? WHERE user_id=? AND course_id=? AND reward>0')
        .run(Number(action.equipped),user,Number(item.id.slice(4)));
      return snapshot(user);
    }
    if (action.equipped===undefined) {
      if (item.owned) return room;
      if (room.balance<item.price) throw new ApiError(409,'Недостаточно коинов');
      db.prepare('INSERT INTO room_items(user_id,item,price) VALUES(?,?,?)').run(user,item.id,item.price);
      db.prepare('UPDATE rooms SET cared_at=? WHERE user_id=?').run(now(),user);
    } else if (!item.owned) throw new ApiError(409,'Сначала купите предмет');
    if (action.equipped===false) {
      db.prepare('DELETE FROM room_slots WHERE user_id=? AND style=? AND item=?').run(user,room.style,item.id);
    } else {
      db.prepare(`INSERT INTO room_slots(user_id,style,slot,item) VALUES(?,?,?,?)
        ON CONFLICT(user_id,style,slot) DO UPDATE SET item=excluded.item`).run(user,room.style,item.slot,item.id);
    }
  }
  return snapshot(user);
});

export const room = Router();
room.use((_req,res,next)=>{
  if (res.locals.user.role!=='student') throw new ApiError(403,'Комната доступна студентам');
  next();
});
room.get('/',(_req,res)=>{res.json(update().immediate(res.locals.user.id))});
room.put('/style',(req,res)=>{
  res.json(update().immediate(res.locals.user.id,{kind:'style',style:styles.parse(req.body?.style)}));
});
room.post('/care',(_req,res)=>{res.json(update().immediate(res.locals.user.id,{kind:'care'}))});
room.put('/:id',(req,res)=>{res.json(update().immediate(res.locals.user.id,{kind:'item',id:req.params.id}))});
room.patch('/:id',(req,res)=>{
  res.json(update().immediate(res.locals.user.id,{kind:'item',id:req.params.id,equipped:z.boolean().parse(req.body?.equipped)}));
});
