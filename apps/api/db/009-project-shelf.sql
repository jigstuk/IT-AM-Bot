CREATE TABLE project_shelf (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  profile_id INTEGER NOT NULL,
  repo TEXT NOT NULL
);
PRAGMA user_version=9;
