ALTER TABLE battles ADD COLUMN level TEXT NOT NULL DEFAULT 'easy'
  CHECK(level IN ('easy','medium','hard'));
PRAGMA user_version=15;
