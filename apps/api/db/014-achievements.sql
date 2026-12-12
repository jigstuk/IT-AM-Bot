ALTER TABLE achievements ADD COLUMN reviewed_by INTEGER REFERENCES users(id) CHECK(reviewed_by<>user_id);
ALTER TABLE achievements ADD COLUMN reviewed_at INTEGER;
ALTER TABLE achievements ADD COLUMN comment TEXT NOT NULL DEFAULT '';
ALTER TABLE achievements ADD COLUMN reward INTEGER NOT NULL DEFAULT 0
  CHECK(reward=0 OR (reward=75 AND status='approved' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL));
CREATE INDEX achievements_profile ON achievements(user_id,status);
PRAGMA user_version=14;
