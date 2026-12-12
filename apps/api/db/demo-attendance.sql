CREATE TABLE demo_attendance_seed (created_at INTEGER DEFAULT(unixepoch()));
INSERT INTO demo_attendance_seed DEFAULT VALUES;
INSERT OR IGNORE INTO users(telegram_id,name,"group",role) VALUES
 (-9,'Софья Морозова','БИВТ-25-1','student'),
 (-10,'Даниил Попов','БПМ-24-2','student'),
 (-11,'Алиса Белова','БПМ-24-2','student'),
 (-12,'Лев Васильев','БИВТ-25-1','student'),
 (-13,'Вера Захарова','БИС-25-3','student'),
 (-14,'Марк Егоров','БИС-25-3','student');
CREATE TEMP TABLE examples(title,days,seats,visits);
INSERT INTO examples VALUES ('Введение в Git',34,4,2),('Вечер алгоритмов',16,5,4),('Основы Python',6,6,5),('Разбор портфолио',4,3,3);
INSERT INTO events(organizer_id,title,description,date,time,location,type,requires_registration)
 SELECT u.id,title,'Встреча сообщества IT AM · демонстрационные данные',date('now','+3 hours','-'||days||' days'),'18:00','Б-403','Практикум',1
 FROM users u,examples WHERE u.telegram_id=-2;
INSERT INTO registrations(user_id,event_id,created_at)
 SELECT u.id,e.id,unixepoch(e.date||'T12:00:00+03:00') FROM examples s JOIN events e ON e.title=s.title
 JOIN users u ON -u.telegram_id BETWEEN 9 AND 8+s.seats
 WHERE e.description='Встреча сообщества IT AM · демонстрационные данные';
INSERT INTO checkins(user_id,event_id,checked_at,qr_code)
 SELECT u.id,e.id,unixepoch(e.date||'T18:00:00+03:00')+(-u.telegram_id-9)*75,'demo'
 FROM examples s JOIN events e ON e.title=s.title JOIN users u ON -u.telegram_id BETWEEN 9 AND 8+s.visits
 WHERE e.description='Встреча сообщества IT AM · демонстрационные данные';
DROP TABLE examples;
