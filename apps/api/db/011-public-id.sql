ALTER TABLE users ADD COLUMN public_id TEXT COLLATE NOCASE;
CREATE UNIQUE INDEX users_public_id ON users(public_id);

-- Use the same allocation logic for existing accounts and future signups.
CREATE VIEW pending_public_ids AS SELECT id FROM users WHERE public_id IS NULL;
CREATE TRIGGER allocate_public_id INSTEAD OF INSERT ON pending_public_ids
BEGIN
  UPDATE users SET public_id=(
    WITH RECURSIVE candidates(chars,code) AS (
      VALUES ('23456789ABCDEFGHJKLMNPQRSTUVWXYZ',NULL)
      UNION ALL
      SELECT chars, 'AM-' || substr(chars,1+(random() & 31),1)
                          || substr(chars,1+(random() & 31),1)
                          || substr(chars,1+(random() & 31),1)
                          || substr(chars,1+(random() & 31),1)
                          || substr(chars,1+(random() & 31),1)
      FROM candidates
    )
    SELECT code FROM candidates WHERE code IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM users WHERE public_id=code) LIMIT 1
  ) WHERE id=NEW.id AND public_id IS NULL;
END;

INSERT INTO pending_public_ids SELECT id FROM users;
CREATE TRIGGER assign_public_id AFTER INSERT ON users WHEN NEW.public_id IS NULL
BEGIN
  INSERT INTO pending_public_ids(id) VALUES(NEW.id);
END;

CREATE TRIGGER keep_public_id BEFORE UPDATE OF public_id ON users
WHEN OLD.public_id IS NOT NULL AND NEW.public_id IS NOT OLD.public_id COLLATE BINARY
BEGIN
  SELECT RAISE(ABORT,'Public ID is permanent');
END;
PRAGMA user_version=11;
