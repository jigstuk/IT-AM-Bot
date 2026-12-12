import { Router } from 'express';
import { z } from 'zod';
import { db, jury } from './db';
import { ApiError } from './http';

const username = z.string().trim().max(39).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/i);
const account = z.object({
  login: username, id: z.number().int().positive(),
  name: z.string().nullable(), bio: z.string().nullable()
});
const repository = z.object({
  name: z.string().regex(/^[\w.-]+$/), description: z.string().nullable(),
  language: z.string().nullable(), stargazers_count: z.number(), private: z.boolean()
});

async function github(path:string) {
  try {
    const response = await fetch('https://api.github.com/users/'+path, {
      headers:{'User-Agent':'IT-AM-Bot'}, signal:AbortSignal.timeout(8000)
    });
    if (response.status===404) throw new ApiError(404,'Профиль GitHub не найден. Проверьте имя.');
    if ([403,429].includes(response.status)) throw new ApiError(429,'GitHub ограничил запросы. Попробуйте позже.');
    if (response.ok) return await response.json();
  } catch (error) {
    if (error instanceof ApiError) throw error;
  }
  throw new ApiError(503,'GitHub временно недоступен. Попробуйте позже или откройте демопример.');
}

async function lookup(login:string) {
  const [profile,projects] = await Promise.all([
    github(login), github(login+'/repos?type=owner&sort=updated&per_page=30')
  ]);
  const user = account.safeParse(profile);
  const repos = repository.array().safeParse(projects);
  if (!user.success || !repos.success) throw new ApiError(502,'Не удалось прочитать данные GitHub');
  return {...user.data,repos:repos.data.filter(repo=>!repo.private)};
}

type Portfolio = Awaited<ReturnType<typeof lookup>>;
const example:Portfolio={
  id:0,login:'anna-demo',name:'Анна Соколова',bio:'Студентка МИСИС. Создаю приложения для кампуса.',
  repos:[
    {name:'campus-map',description:'Навигация по корпусам и аудиториям',language:'TypeScript',stargazers_count:24,private:false},
    {name:'study-buddy',description:'Бот для совместной подготовки к экзаменам',language:'Python',stargazers_count:16,private:false},
    {name:'mood-board',description:'Коллекция цветовых палитр',language:'JavaScript',stargazers_count:8,private:false}
  ]
};

export function savedPortfolio(user:number):Portfolio|null {
  const saved=db.prepare('SELECT snapshot FROM portfolios WHERE user_id=?').get(user) as {snapshot:string}|undefined;
  return saved?JSON.parse(saved.snapshot):null;
}

function project(user:number,profileId:number,name:string) {
  const profile=profileId===0?example:savedPortfolio(user);
  if (!profile || profile.id!==profileId) return null;
  const repo=profile.repos.find(r=>r.name===name && !r.private);
  return repo?{...repo,login:profile.login,profileId}:null;
}

export function shelfProject(user:number) {
  const row=db.prepare('SELECT profile_id,repo FROM project_shelf WHERE user_id=?').get(user) as
    {profile_id:number;repo:string}|undefined;
  return row?project(user,row.profile_id,row.repo):null;
}
const cache = new Map<string,{data:Portfolio; expires:number}>();
async function search(login:string) {
  if(jury) throw new ApiError(403,'В демо для жюри доступен только пример портфолио');
  const key = login.toLowerCase();
  const entry = cache.get(key);
  if (entry && entry.expires>Date.now()) return entry.data;
  const data = await lookup(key);
  if (cache.size>=100) cache.delete(cache.keys().next().value!);
  cache.set(key,{data,expires:Date.now()+300000});
  return data;
}

export const portfolio = Router();
portfolio.use((_req,res,next)=>{
  if (res.locals.user.role!=='student') throw new ApiError(403,'Портфолио доступно студентам');
  next();
});
portfolio.get('/',(_req,res)=>{
  res.json(savedPortfolio(res.locals.user.id));
});
portfolio.get('/example',(_req,res)=>{res.json(example)});
portfolio.get('/shelf',(_req,res)=>{res.json(shelfProject(res.locals.user.id))});
portfolio.put('/shelf',(req,res)=>{
  const user=res.locals.user.id;
  const {profileId,name}=z.object({profileId:z.number().int().nonnegative(),name:z.string().min(1).max(255)}).parse(req.body);
  const entry=project(user,profileId,name);
  if (!entry) throw new ApiError(409,'Сначала сохраните проект в портфолио.');
  db.prepare(`INSERT INTO project_shelf(user_id,profile_id,repo) VALUES(?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET profile_id=excluded.profile_id,repo=excluded.repo`).run(user,profileId,name);
  res.json(entry);
});
portfolio.delete('/shelf',(_req,res)=>{
  db.prepare('DELETE FROM project_shelf WHERE user_id=?').run(res.locals.user.id);
  res.status(204).end();
});
portfolio.get('/search',async(req,res)=>{
  res.json(await search(username.parse(req.query.login)));
});
portfolio.put('/',async(req,res)=>{
  const {login,selected} = z.object({login:username,selected:z.array(z.string()).max(3)}).parse(req.body);
  const profile = await search(login);
  const repos = profile.repos.filter(repo=>selected.includes(repo.name));
  if (repos.length!==selected.length) throw new ApiError(409,'Список проектов изменился. Повторите поиск.');
  const snapshot = {...profile,repos};
  const user=res.locals.user.id;
  db.transaction(()=>{
    db.prepare(`INSERT INTO portfolios(user_id,snapshot) VALUES(?,?)
      ON CONFLICT(user_id) DO UPDATE SET snapshot=excluded.snapshot`).run(user,JSON.stringify(snapshot));
    if (!shelfProject(user)) db.prepare('DELETE FROM project_shelf WHERE user_id=?').run(user);
  }).immediate();
  res.json(snapshot);
});
