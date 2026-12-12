import { Router } from 'express';
import { z } from 'zod';
import { db } from './db';
import { effectiveRole } from './auth';
import { coinBalance } from './room';
import { ApiError } from './http';

const levels=['easy','medium','hard'] as const;
type Level=typeof levels[number];
type Battle = {
  level:Level;
  id:number;
  challenger:number;
  opponent:number;
  deadline:number;
  state:'pending'|'playing'|'finished'|'expired';
  winner:number|null;
};
type Answer = {user_id:number; correct:number; submitted_at:number};
const actionSchema = z.discriminatedUnion('action', [
  z.object({action:z.literal('invite'), level:z.enum([...levels,'random']).default('easy'), previous:z.number().int().nonnegative(),target:z.number().int().positive().safe().optional()}).strict(),
  z.object({action:z.literal('decline'),id:z.number().int().positive()}),
  z.object({action:z.literal('cancel'),id:z.number().int().positive()}),
  z.object({action:z.literal('accept'), id:z.number().int().positive()}),
  z.object({action:z.literal('answer'), id:z.number().int().positive(), answer:z.string().trim().regex(/^-?\d{1,9}$/)})
]);
const reward = 100;
const duration = 60000;
const tasks:Record<Level,{code:string;answer:number}>={
  easy:{code:'let score = 0;\nfor (const n of [2, 5, 8, 3]) {\n  if (n % 2 === 0) score += n;\n}\nconsole.log(score);',answer:10},
  medium:{code:`const nums = [2, 4, 1, 6];
const sum = nums
  .map((x, i) => x + i)
  .filter(x => x % 2)
  .reduce((a, b) => a + b, 0);
console.log(sum);`,answer:17},
  hard:{code:`function make(n) {
  return x => {
    n += x;
    return n;
  };
}
const a = make(2);
const b = make(4);
const sum = a(b(1)) + b(a(3));
console.log(sum);`,answer:22}
};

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

type Player={id:number;name:string;telegramId:number};
function player(id:number){
  return db.prepare(`SELECT u.id,u.name,u.telegram_id AS telegramId FROM users u
    WHERE u.id=? AND ${effectiveRole}='student'`).get(id) as Player|undefined;
}
function eligible(a:Player,b:Player){
  return a.id!==b.id && ((a.telegramId>0&&b.telegramId>0) ||
    ([-1,-3].includes(a.telegramId)&&[-1,-3].includes(b.telegramId)));
}
export function canChallenge(viewer:number,target:number){
  const a=player(viewer),b=player(target);
  return !!a&&!!b&&eligible(a,b);
}
function defaultOpponent(me:Player){
  const id=me.telegramId===-1?-3:me.telegramId===-3?-1:-4;
  if(id===-4) db.prepare("INSERT OR IGNORE INTO users(telegram_id,name,role) VALUES(-4,'Демосоперник','student')").run();
  return db.prepare('SELECT id,name,telegram_id AS telegramId FROM users WHERE telegram_id=?').get(id) as Player;
}
function latest(user:number){
  return db.prepare('SELECT * FROM battles WHERE challenger=? OR opponent=? ORDER BY id DESC LIMIT 1')
    .get(user,user) as Battle|undefined;
}
function active(b:Battle|undefined){
  return b?.state==='pending'||b?.state==='playing';
}
const play=()=>db.transaction((user:number, command?:z.infer<typeof actionSchema>)=>{
  const me=player(user);
  if(!me) throw new ApiError(403,'Дуэль доступна студентам');
  const time=Date.now();
  let battle=latest(user);
  let rival=battle?player(battle.opponent===user?battle.challenger:battle.opponent):undefined;
  let answers=battle ? answersFor(battle.id) : [];
  if (battle) settle(battle,answers,time);
  if(command?.action==='invite' && command.previous===(battle?.id??0)){
    if(active(battle)) throw new ApiError(409,'Сначала завершите текущую дуэль');
    if(command.target===user) throw new ApiError(400,'Нельзя вызвать себя');
    rival=command.target===undefined?defaultOpponent(me):player(command.target);
    if(!rival || (command.target!==undefined&&!eligible(me,rival)))
      throw new ApiError(403,'Этот соперник недоступен');
    const practice=rival.telegramId===-4;
    if(!practice){
      const otherBattle=latest(rival.id);
      if(otherBattle&&active(otherBattle))settle(otherBattle,answersFor(otherBattle.id),time);
      if(active(otherBattle))throw new ApiError(409,'Соперник уже участвует в дуэли. Попробуйте позже.');
    }
    const options=levels.filter(level=>level!==battle?.level);
    const level=command.level==='random'?options[Math.floor(Math.random()*options.length)]:command.level;
    battle=db.prepare("INSERT INTO battles(challenger,opponent,deadline,state,level) VALUES(?,?,?,?,?) RETURNING *")
      .get(user,rival.id,time+(practice?duration:300000),practice?'playing':'pending',level) as Battle;
    if (practice) {
      // В тренировке соперник сразу принимает вызов и ошибается.
      db.prepare('INSERT INTO battle_answers VALUES(?,?,0,?)').run(battle.id,rival.id,time);
    }
    answers=answersFor(battle.id);
  }
  if(command && command.action!=='invite' && command.id!==battle?.id)
    throw new ApiError(409,'Эта дуэль недоступна. Обновите страницу.');
  if (battle && command && command.action!=='invite') {
    if((command.action==='cancel'||command.action==='decline')&&battle.state==='pending'){
      const allowed=command.action==='cancel'?battle.challenger:battle.opponent;
      if(user!==allowed) throw new ApiError(403,'Действие недоступно');
      battle.state='expired';
      battle.deadline=0;
      db.prepare("UPDATE battles SET state='expired',deadline=0 WHERE id=?").run(battle.id);
    }
    if (command.action==='accept' && battle.state==='pending') {
      if (user!==battle.opponent) throw new ApiError(403,'Приглашение принимает соперник');
      battle.state='playing';
      battle.deadline=time+duration;
      db.prepare("UPDATE battles SET state='playing',deadline=? WHERE id=?").run(battle.deadline,battle.id);
    }
    if (command.action==='answer' && battle.state==='playing') {
      db.prepare('INSERT OR IGNORE INTO battle_answers VALUES(?,?,?,?)')
        .run(battle.id,user,Number(Number(command.answer)===tasks[battle.level].answer),time);
      answers=answersFor(battle.id);
      settle(battle,answers,time);
    }
  }
  if(!rival)rival=defaultOpponent(me);
  const practice=rival.telegramId===-4;
  const other={id:rival.id,name:rival.name};
  const balance=coinBalance(user);
  return {battle,other,practice,balance,reward,remaining:Math.max(0,(battle?.deadline??0)-time),
    submitted:answers.some(a=>a.user_id===user),otherSubmitted:answers.some(a=>a.user_id===other.id),
    task:battle?.state==='playing'?tasks[battle.level].code:undefined};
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
battles.get('/active',(_req,res)=>{
  const user=res.locals.user.id;
  const current=latest(user);
  if(!current||!active(current)||current.deadline<=Date.now()){res.json(null);return}
  const incoming=current.opponent===user;
  const rival=player(incoming?current.challenger:current.opponent);
  res.json(rival?{name:rival.name,incoming,playing:current.state==='playing'}:null);
});
battles.get('/',(_req,res)=>{res.json(play().immediate(res.locals.user.id))});
battles.post('/',(req,res)=>{res.json(play().immediate(res.locals.user.id,actionSchema.parse(req.body)))});
