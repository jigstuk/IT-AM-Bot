CREATE TABLE soundtracks (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  url TEXT NOT NULL DEFAULT ''
);
PRAGMA user_version = 7;
