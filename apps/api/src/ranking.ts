import {Router} from 'express';
import {z} from 'zod';
import {db} from './db';
import {effectiveRole} from './auth';
import {settleDueBattles} from './battles';

export const ranking=Router();
const categories=z.enum(['overall','wins','visits','courses']);
type Student={id:number;name:string;wins:number;visits:number;courses:number;achievements:number};

ranking.get('/',(req,res)=>{
  const category=categories.default('overall').parse(req.query.category);
  const mineOnly=z.enum(['1','0']).default('0').parse(req.query.mine)==='1';
  const viewer=res.locals.user;
  const students=db.transaction(()=>{
    settleDueBattles();
    return db.prepare(`WITH
      wins AS (SELECT winner AS id,count(*) n FROM battles WHERE state='finished' AND winner IS NOT NULL GROUP BY winner),
      visits AS (SELECT c.user_id AS id,count(*) n FROM checkins c JOIN events e ON e.id=c.event_id
        WHERE e.organizer_id<>c.user_id GROUP BY c.user_id),
      courses_done AS (SELECT en.user_id AS id,count(*) n FROM enrollments en JOIN courses c ON c.id=en.course_id
        WHERE c.kind='course' AND en.completed_at IS NOT NULL GROUP BY en.user_id),
      awards AS (SELECT user_id AS id,count(*) n FROM achievements WHERE status='approved' GROUP BY user_id)
      SELECT u.id,u.name,coalesce(w.n,0) wins,coalesce(v.n,0) visits,coalesce(d.n,0) courses,coalesce(a.n,0) achievements
      FROM users u LEFT JOIN wins w ON w.id=u.id LEFT JOIN visits v ON v.id=u.id
      LEFT JOIN courses_done d ON d.id=u.id LEFT JOIN awards a ON a.id=u.id
      WHERE (u.telegram_id<0)=? AND u.telegram_id NOT IN (-4,-99) AND ${effectiveRole}='student'`).all(viewer.demoAccount) as Student[];
  }).immediate();
  const results=students.map(s=>({
    id:s.id,name:s.name,
    score:category==='overall'?100*s.wins+50*s.visits+150*s.courses+75*s.achievements:s[category]
  })).sort((a,b)=>b.score-a.score||a.id-b.id);
  let place=0;
  const rows=results.map((s,i)=>{
    if(i===0||s.score!==results[i-1].score)place=i+1;
    return {...s,place:s.score?place:null};
  });
  const mine=rows.find(row=>row.id===viewer.id)??null;
  res.json({mine,rows:mineOnly?[]:rows.filter(r=>r.score>0)});
});
