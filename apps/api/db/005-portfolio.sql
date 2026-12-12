CREATE TABLE portfolios (
  user_id INTEGER PRIMARY KEY REFERENCES users(id),
  snapshot TEXT NOT NULL
);
PRAGMA user_version=5;
