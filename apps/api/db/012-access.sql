CREATE TABLE access_roles (
 user_id INTEGER PRIMARY KEY REFERENCES users,
 level TEXT NOT NULL CHECK(level IN ('none','organizer','admin','owner'))
);
CREATE UNIQUE INDEX one_owner ON access_roles(level) WHERE level='owner';
CREATE TABLE organizer_requests (
 id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users,
 club TEXT NOT NULL, position TEXT NOT NULL, plans TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 created_at INTEGER NOT NULL DEFAULT(unixepoch()), reviewed_by INTEGER REFERENCES users, reviewed_at INTEGER
);
CREATE UNIQUE INDEX one_request ON organizer_requests(user_id) WHERE status='pending';

ALTER TABLE notifications RENAME TO old_notifications;
CREATE TABLE notifications (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users, event_id INTEGER REFERENCES events,
 kind TEXT NOT NULL, due_at INTEGER NOT NULL, lease TEXT, lease_until INTEGER, sent_at INTEGER, failed_at INTEGER,
 UNIQUE(user_id,event_id,kind),
 CHECK((event_id IS NOT NULL AND kind IN ('registration','reminder','checkin'))
    OR (event_id IS NULL AND kind IN ('approved','rejected')))
);
INSERT INTO notifications SELECT id,user_id,event_id,kind,due_at,lease,lease_until,sent_at,failed_at FROM old_notifications;
DROP TABLE old_notifications;
CREATE INDEX notifications_due ON notifications(sent_at,due_at);
PRAGMA user_version=12;
