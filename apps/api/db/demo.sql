INSERT INTO users(telegram_id,name,username,"group",role) VALUES
 (-1,'Анна Соколова','anna_demo','БИВТ-25-1','student'),
 (-2,'Илья Орлов','ilya_demo','IT at MISIS','organizer');
WITH sample(title,description,offset,time,location,type,reg,speakers) AS (VALUES
 ('Дизайн интерфейсов','Разберём прототип и соберём экран в Figma.','+0 days','19:00','Б-403','Практикум',1,'["Илья Орлов"]'),
 ('Открытая лаборатория','Знакомство с проектами студенческих команд.','+0 days','20:00','Коворкинг','Встреча',0,'[]'),
 ('Старт в backend','Спроектируем HTTP API для студенческого сервиса.','+1 day','17:00','Г-212','Воркшоп',1,'["Илья Орлов"]'),
 ('ML за чашкой чая','Открытое обсуждение проектов машинного обучения.','+1 day','18:30','Коворкинг','Митап',0,'[]'),
 ('Хакатон IT AM','Создайте прототип в команде за один день.','+7 days','10:00','Актовый зал','Хакатон',1,'[]'),
 ('Встреча первокурсников','Знакомство с сообществом IT at MISIS.','-2 days','16:00','Б-101','Встреча',1,'[]'))
INSERT INTO events(organizer_id,title,description,date,time,location,type,requires_registration,speakers)
 SELECT (SELECT id FROM users WHERE telegram_id=-2),title,description,date('now','+3 hours',offset),time,location,type,reg,speakers FROM sample;
INSERT INTO courses(title,description,mentor,schedule,kind) VALUES
 ('React с нуля','Компоненты, состояние и командный проект.','Илья Орлов','Вт, 18:00','course'),
 ('Python для аналитики','Обработка данных и визуализация.','Анна Петрова','Ср, 17:00','course'),
 ('UX-практика','От интервью до интерактивного прототипа.','Мария Ли','Пт, 18:30','course'),
 ('Клуб разработчиков','Обсуждение пет-проектов и взаимное ревью.','Илья Орлов','Чт, 19:00','club');
INSERT INTO registrations(user_id,event_id) SELECT u.id,e.id FROM users u,events e WHERE u.telegram_id=-1 AND e.title IN ('Старт в backend','Встреча первокурсников');
INSERT INTO checkins(user_id,event_id,checked_at,qr_code) SELECT u.id,e.id,unixepoch(e.date||'T'||e.time||':00+03:00'),'demo' FROM users u,events e WHERE u.telegram_id=-1 AND e.title='Встреча первокурсников';
