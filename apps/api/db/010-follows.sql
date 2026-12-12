CREATE TABLE follows (
  follower INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  followed INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (follower,followed),
  CHECK (follower<>followed)
);
CREATE INDEX follows_by_target ON follows(followed,follower);
PRAGMA user_version=10;
