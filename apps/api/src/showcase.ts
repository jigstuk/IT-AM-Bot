import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createVisitorDatabase, visitor } from './db';

const lifetime=30*60*1000;
type Visit={db:ReturnType<typeof createVisitorDatabase>;last:number;started:number;hits:number};

export function showcase(){
  const router=Router();
  const visits=new Map<string,Visit>();
  const html=readFileSync(resolve(__dirname,'../../web/dist/index.html'),'utf8')
    .replace('<html lang="ru">','<html lang="ru" data-jury="true">')
    .replace(/<script[^>]+telegram\.org[^>]*><\/script>/g,'')
    .replace(/<link[^>]+fonts\.googleapis\.com[^>]*>/g,'');
  function remove(key:string,visit:Visit){
    visits.delete(key);
    visit.db.close();
  }
  setInterval(()=>{
    for(const [key,visit] of visits) if(Date.now()-visit.last>=lifetime) remove(key,visit);
  },60000).unref();

  router.use((_req,res,next)=>{
    res.set({
      'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
      'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
    });
    next();
  });
  router.get(['/','/index.html'],(_req,res)=>{res.type('html').send(html)});
  router.get('/api/health',(_req,res)=>{res.json({status:'ok',mode:'jury'})});
  router.use(['/api/internal','/api/auth/telegram'],(_req,res)=>{res.sendStatus(404)});
  router.use('/api',(req,res,next)=>{
    if(req.get('sec-fetch-site')==='cross-site'){
      res.sendStatus(403);return;
    }
    const now=Date.now();
    let key=req.get('X-Visit')||'';
    let visit=visits.get(key);
    if(visit && now-visit.last>=lifetime){remove(key,visit);visit=undefined}
    if(req.method==='DELETE' && req.path==='/visit'){
      if(visit) remove(key,visit);
      res.sendStatus(204);return;
    }
    if(!visit){
      if(req.method!=='POST'||req.path!=='/auth/demo'||!req.is('application/json')){
        res.status(401).json({error:'Демосессия завершена. Обновите страницу.'});return;
      }
      if(!['student','organizer','opponent','mentorPython','mentorUX','admin'].includes(req.body?.role)){
        res.status(400).json({error:'Выберите демороль'});return;
      }
      if(visits.size>=40){
        res.status(503).json({error:'Все места заняты. Попробуйте чуть позже.'});return;
      }
      key=randomBytes(32).toString('base64url');
      visit={db:createVisitorDatabase(),last:now,started:now,hits:0};
      visits.set(key,visit);
    }
    if(now-visit.started>60000){visit.hits=0;visit.started=now}
    if(++visit.hits>240){
      res.status(429).json({error:'Слишком много запросов. Подождите минуту.'});return;
    }
    visit.last=now;
    res.set('X-Visit',key);
    visitor.run(visit.db,next);
  });
  return router;
}
