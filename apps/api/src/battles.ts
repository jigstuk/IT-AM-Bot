import { Router } from 'express';
import { z } from 'zod';
import { db } from './db';
import { coinBalance } from './room';
import { ApiError } from './http';

type Battle = {
  id:number;
  challenger:number;
  opponent:number;
  deadline:number;
  state:'pending'|'playing'|'finished'|'expired';
  winner:number|null;
};
type Answer = {user_id:number; correct:number; submitted_at:number};
const actionSchema = z.discriminatedUnion('action', [
  z.object({action:z.literal('invite'), previous:z.number().int().nonnegative()}),
  z.object({action:z.literal('accept'), id:z.number().int().positive()}),
  z.object({action:z.literal('answer'), id:z.number().int().positive(), answer:z.string().trim().regex(/^-?\d{1,9}$/)})
]);
const reward = 100;
const duration = 60000;
const task = 'let score = 0;\nfor (const n of [2, 5, 8, 3]) {\n  if (n % 2 === 0) score += n;\n}\nconsole.log(score);';

function answersFor(id:number) {
  return db.prepare('SELECT * FROM battle_answers WHERE battle_id=? ORDER BY submitted_at').all(id) as Answer[];
}

function settle(battle:Battle, answers:Answer[], time:number) {
  if (battle.state==='pending' && time>=battle.deadline) {
    battle.state='expired';
    db.prepare("UPDATE battles SET state='expired' WHERE id=?").run(battle.id);
  }
  if (battle.state!=='playing' || (answers.length<2 && time<battle.deadline)) return;
  const [first,second]=answers.filter(a=>a.correct);
  battle.winner=first && first.submitted_at!==second?.submitted_at ? first.user_id : null;
  battle.state='finished';
  db.prepare("UPDATE battles SET state='finished',winner=? WHERE id=?").run(battle.winner,battle.id);
  if (battle.winner) {
    db.prepare('INSERT INTO battle_rewards(battle_id,user_id,coins) VALUES(?,?,?)').run(battle.id,battle.winner,reward);
  }
}

function opponentFor(user:number) {
  const player=db.prepare("SELECT telegram_id FROM users WHERE id=? AND role='student' AND (telegram_id>0 OR telegram_id IN (-1,-3,-99))").get(user) as {telegram_id:number}|undefined;
  if (!player) throw new ApiError(403,'Дуэль доступна студентам');
  const practice=player.telegram_id>0 || player.telegram_id===-99;
  if (practice) {
    db.prepare("INSERT OR IGNORE INTO users(telegram_id,name,role) VALUES(-4,'Демосоперник','student')").run();
  }
  const telegramId=practice ? -4 : player.telegram_id===-1 ? -3 : -1;
  const other=db.prepare("SELECT id,name FROM users WHERE telegram_id=? AND role='student'").get(telegramId) as {id:number;name:string}|undefined;
  if (!other) throw new ApiError(409,'Соперник недоступен');
  return {other,practice};
}

const play=()=>db.transaction((user:number, command?:z.infer<typeof actionSchema>)=>{
  const {other,practice}=opponentFor(user);
  const time=Date.now();
  let battle=db.prepare(`SELECT * FROM battles WHERE (challenger=? AND opponent=?)
    OR (challenger=? AND opponent=?) ORDER BY id DESC LIMIT 1`)
    .get(user,other.id,other.id,user) as Battle|undefined;
  let answers=battle ? answersFor(battle.id) : [];
  if (battle) settle(battle,answers,time);
  if (command?.action==='invite' && command.previous===(battle?.id??0) &&
      (!battle || battle.state==='expired' || battle.state==='finished')) {
    battle=db.prepare("INSERT INTO battles(challenger,opponent,deadline,state) VALUES(?,?,?,?) RETURNING *")
      .get(user,other.id,time+(practice?duration:300000),practice?'playing':'pending') as Battle;
    if (practice) {
      // В тренировке соперник сразу принимает вызов и ошибается.
      db.prepare('INSERT INTO battle_answers VALUES(?,?,0,?)').run(battle.id,other.id,time);
    }
    answers=answersFor(battle.id);
  }
  if (battle && command && command.action!=='invite' && command.id===battle.id) {
    if (command.action==='accept' && battle.state==='pending') {
      if (user!==battle.opponent) throw new ApiError(403,'Приглашение принимает соперник');
      battle.state='playing';
      battle.deadline=time+duration;
      db.prepare("UPDATE battles SET state='playing',deadline=? WHERE id=?").run(battle.deadline,battle.id);
    }
    if (command.action==='answer' && battle.state==='playing') {
      db.prepare('INSERT OR IGNORE INTO battle_answers VALUES(?,?,?,?)')
        .run(battle.id,user,Number(Number(command.answer)===10),time);
      answers=answersFor(battle.id);
      settle(battle,answers,time);
    }
  }
  const balance=coinBalance(user);
  return {battle,other,practice,balance,reward,remaining:Math.max(0,(battle?.deadline??0)-time),
    submitted:answers.some(a=>a.user_id===user),otherSubmitted:answers.some(a=>a.user_id===other.id),
    task:battle?.state==='playing'?task:undefined};
});

export const battles=Router();
battles.use((_req,res,next)=>{
  if (res.locals.user.role!=='student') throw new ApiError(403,'Дуэль доступна студентам');
  next();
});
export function settleDueBattles(user?:number) {
  const time=Date.now();
  const due=db.prepare(`SELECT * FROM battles WHERE state='playing' AND deadline<=?
    AND (? IS NULL OR challenger=? OR opponent=?)`).all(time,user??null,user??null,user??null) as Battle[];
  for (const battle of due) settle(battle,answersFor(battle.id),time);
}
battles.get('/',(_req,res)=>{res.json(play().immediate(res.locals.user.id))});
battles.post('/',(req,res)=>{res.json(play().immediate(res.locals.user.id,actionSchema.parse(req.body)))});
