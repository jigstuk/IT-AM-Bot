import express from 'express';
import { resolve } from 'node:path';
import cors from 'cors';
import { showcase } from './showcase';
import { db, demo, jury } from './db';
import { auth, authenticated } from './auth';
import { ranking } from './ranking';
import { events } from './events';
import { checkins } from './checkins';
import { catalog } from './catalog';
import { battles } from './battles';
import { room } from './room';
import { portfolio } from './portfolio';
import { jobs } from './notifications';
import { access } from './access';
import { errors } from './http';

export const app = express();
app.disable('x-powered-by');
const origins = (process.env.WEB_ORIGIN || 'http://localhost:5173').split(',').map(s=>s.trim());
if (!jury) app.use(cors({ origin:origins }));
app.use(express.json({limit:'32kb'}));
if (jury) app.use(showcase());
app.use((_req,res,next)=>{ res.set('Cache-Control','no-store'); next(); });
app.get('/api/health',(_req,res)=>{ db.prepare('SELECT 1').get(); res.json({status:'ok'}); });
app.use('/api/auth',(req,res,next)=>{
  if (!jury && demo && req.path === '/demo') {
    const hostname = req.hostname;
    const origin = req.get('origin');
    const sameOrigin = origin === req.protocol + '://' + req.get('host');
    if (!['localhost','127.0.0.1','[::1]'].includes(hostname || '') || (origin && !sameOrigin && !origins.includes(origin))) {
      res.status(403).json({error:'Демовход доступен локально'}); return;
    }
  }
  next();
},auth);
app.use('/api/internal/notifications',jobs);
app.use('/api',authenticated);
app.use('/api/ranking',ranking);
app.use('/api/access',access);
app.use('/api/portfolio',portfolio);
app.use('/api/battle',battles);
app.use('/api/room',room);
app.use('/api/events',events,checkins);
app.use('/api',catalog);
app.use(express.static(resolve(__dirname,'../../web/dist')));
app.use((_req,res)=>{ res.status(404).json({error:'Маршрут не найден'}); });
app.use(errors);
