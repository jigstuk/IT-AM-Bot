CREATE TABLE battles (
  id INTEGER PRIMARY KEY,
  challenger INTEGER NOT NULL REFERENCES users(id),
  opponent INTEGER NOT NULL REFERENCES users(id),
  deadline INTEGER NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('pending','playing','finished','expired')),
  winner INTEGER REFERENCES users(id),
  CHECK(challenger <> opponent)
);
CREATE TABLE battle_answers (
  battle_id INTEGER NOT NULL REFERENCES battles(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  correct INTEGER NOT NULL,
  submitted_at INTEGER NOT NULL,
  PRIMARY KEY(battle_id,user_id)
);
CREATE TABLE battle_rewards (
  battle_id INTEGER PRIMARY KEY REFERENCES battles(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  coins INTEGER NOT NULL CHECK(coins > 0)
);
PRAGMA user_version=3;
