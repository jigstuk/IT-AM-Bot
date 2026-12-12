import { AsyncLocalStorage } from 'node:async_hooks';
import Database from 'better-sqlite3';
import { readFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import dotenv from 'dotenv';

const root = resolve(__dirname, '../../..');
export const jury = process.env.ITAM_JURY==='1';
if (jury && (process.env.DATABASE_PATH!==':memory:' || process.env.DEMO_MODE!=='true' ||
    process.env.BOT_TOKEN || process.env.BOT_SERVICE_TOKEN)) throw Error('Для показа используйте npm run jury');
if (!jury) dotenv.config({ path: resolve(root, '.env'), quiet: true });
export const demo = process.env.DEMO_MODE === 'true';
if (!jury && demo && process.env.NODE_ENV === 'production') throw Error('Отключите DEMO_MODE в production');
export const host = process.env.HOST || '127.0.0.1';
if (demo && !['127.0.0.1','::1'].includes(host)) throw Error('Для демо укажите локальный HOST');
const file = process.env.DATABASE_PATH === ':memory:' ? ':memory:' : resolve(root, process.env.DATABASE_PATH || 'data/itam.sqlite');
if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
const main = new Database(file);
export const visitor = new AsyncLocalStorage<Database.Database>();
// Only the isolated showcase resolves a separate connection for each request.
export const db = jury ? new Proxy(main,{
  get(_target,key){
    const connection=visitor.getStore();
    if(!connection) throw Error('Нет демосессии');
    const value=Reflect.get(connection,key);
    return typeof value==='function'?value.bind(connection):value;
  }
}) : main;

export function createVisitorDatabase(){
  if(!jury) throw Error('Режим показа выключен');
  const db=new Database(':memory:');
  initialize(db);
  db.pragma('max_page_count = 1024');
  db.exec("INSERT INTO demo_credits SELECT id,300 FROM users WHERE telegram_id=-1");
  return db;
}

function initialize(db:Database.Database){

db.pragma('foreign_keys = ON');
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');
const script = (name: string) => readFileSync(resolve(__dirname, '../db', name), 'utf8');
db.transaction(() => {
  const version = Number(db.pragma('user_version', { simple: true }));
  const migrations = ['001-initial.sql','002-notification-failures.sql','003-battles.sql','004-room.sql','005-portfolio.sql','006-course-stats.sql','007-soundtrack.sql','008-room-styles.sql','009-project-shelf.sql','010-follows.sql','011-public-id.sql','012-access.sql','013-rewards.sql','014-achievements.sql','015-battle-level.sql'];
  if (!Number.isInteger(version) || version < 0 || version > migrations.length) throw Error('Неизвестная версия базы');
  for (const migration of migrations.slice(version)) db.exec(script(migration));
  if (demo) db.exec(`CREATE TABLE IF NOT EXISTS demo_credits (
    user_id INTEGER PRIMARY KEY REFERENCES users(id),
    coins INTEGER NOT NULL CHECK(coins>=0)
  )`);
  if (demo && !db.prepare('SELECT id FROM users LIMIT 1').get()) db.exec(script('demo.sql'));
  if (demo) db.prepare("INSERT OR IGNORE INTO users(telegram_id,name,role) VALUES(-99,'Демо · Администратор','student')").run();
  if (demo) db.prepare("INSERT OR IGNORE INTO users(telegram_id,name,role) VALUES(-3,'Максим Волков','student')").run();
  if (demo && db.prepare('SELECT 1 FROM users WHERE telegram_id=-1').get() &&
      !db.prepare('SELECT 1 FROM users WHERE telegram_id=-5').get()) db.exec(script('demo-mentors.sql'));
  if (demo && db.prepare('SELECT 1 FROM users WHERE telegram_id=-2').get() &&
      !db.prepare("SELECT 1 FROM sqlite_master WHERE name='demo_attendance_seed'").get()) db.exec(script('demo-attendance.sql'));
}).immediate();
}
if(!jury) initialize(main);

export const now = () => Math.floor(Date.now() / 1000);
export const startsAt = (event: { date: string; time: string }) =>
  Date.parse(event.date + 'T' + event.time + ':00+03:00') / 1000;
