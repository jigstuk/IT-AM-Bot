CREATE TABLE course_mentors (
  user_id INTEGER NOT NULL REFERENCES users(id),
  course_id INTEGER NOT NULL REFERENCES courses(id),
  PRIMARY KEY(user_id,course_id)
);
ALTER TABLE enrollments ADD COLUMN completed_at INTEGER;
PRAGMA user_version=6;
