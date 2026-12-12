CREATE TABLE rooms (
  user_id INTEGER PRIMARY KEY REFERENCES users(id),
  style TEXT NOT NULL DEFAULT 'casual' CHECK(style IN ('casual','cyber','gothic')),
  cared_at INTEGER NOT NULL DEFAULT (unixepoch()),
  care_spent INTEGER NOT NULL DEFAULT 0 CHECK(care_spent>=0)
);
CREATE TABLE room_slots (
  user_id INTEGER NOT NULL,
  style TEXT NOT NULL,
  slot TEXT NOT NULL,
  item TEXT NOT NULL,
  PRIMARY KEY(user_id,style,slot),
  FOREIGN KEY(user_id,item) REFERENCES room_items(user_id,item)
);
INSERT INTO rooms(user_id) SELECT DISTINCT user_id FROM room_items;
INSERT INTO room_slots
  SELECT user_id,'casual',CASE item WHEN 'plant' THEN 'decor' WHEN 'rgb' THEN 'lamp' ELSE 'screen' END,item
  FROM room_items WHERE equipped=1;
ALTER TABLE room_items DROP COLUMN equipped;
PRAGMA user_version=8;
