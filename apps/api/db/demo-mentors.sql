INSERT OR IGNORE INTO users(telegram_id,name,role) VALUES
  (-5,'Анна Петрова','student'),
  (-6,'Мария Ли','student'),
  (-7,'Михаил Ким','student'),
  (-8,'Дарья Смирнова','student');

INSERT OR IGNORE INTO course_mentors(user_id,course_id)
  SELECT u.id,c.id FROM users u JOIN courses c ON c.mentor=u.name
  WHERE u.telegram_id IN (-5,-6) AND c.kind='course';

WITH samples(student,mentor,finished) AS (VALUES
  (-1,-5,1),(-3,-5,1),(-7,-5,0),(-8,-5,1),
  (-3,-6,0),(-7,-6,1),(-8,-6,0))
INSERT OR IGNORE INTO enrollments(user_id,course_id,completed_at)
  SELECT u.id,m.course_id,CASE WHEN s.finished THEN unixepoch() END
  FROM samples s JOIN users u ON u.telegram_id=s.student
  JOIN users teacher ON teacher.telegram_id=s.mentor
  JOIN course_mentors m ON m.user_id=teacher.id;
