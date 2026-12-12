ALTER TABLE checkins ADD COLUMN reward INTEGER NOT NULL DEFAULT 0 CHECK(reward IN (0,50));
ALTER TABLE enrollments ADD COLUMN confirmed_by INTEGER REFERENCES users(id);
ALTER TABLE enrollments ADD COLUMN reward INTEGER NOT NULL DEFAULT 0
  CHECK(reward=0 OR (reward=150 AND confirmed_by IS NOT NULL AND confirmed_by<>user_id AND completed_at IS NOT NULL));
ALTER TABLE enrollments ADD COLUMN displayed INTEGER NOT NULL DEFAULT 0
  CHECK(displayed=0 OR (displayed=1 AND reward>0));
CREATE UNIQUE INDEX one_displayed_trophy ON enrollments(user_id) WHERE displayed=1;
PRAGMA user_version=13;
