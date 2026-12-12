CREATE TABLE room_items (
  user_id INTEGER NOT NULL REFERENCES users(id),
  item TEXT NOT NULL,
  price INTEGER NOT NULL CHECK(price > 0),
  equipped INTEGER NOT NULL DEFAULT 1 CHECK(equipped IN (0,1)),
  PRIMARY KEY(user_id,item)
);
PRAGMA user_version=4;
