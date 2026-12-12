CREATE TABLE users (
 id INTEGER PRIMARY KEY, telegram_id INTEGER UNIQUE NOT NULL, name TEXT NOT NULL,
 username TEXT, "group" TEXT NOT NULL DEFAULT '', role TEXT NOT NULL CHECK(role IN ('student','organizer'))
);
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users, expires_at INTEGER NOT NULL);
CREATE TABLE events (
 id INTEGER PRIMARY KEY, organizer_id INTEGER NOT NULL REFERENCES users, title TEXT NOT NULL,
 description TEXT NOT NULL, date TEXT NOT NULL, time TEXT NOT NULL, location TEXT NOT NULL,
 type TEXT NOT NULL, requires_registration INTEGER NOT NULL CHECK(requires_registration IN (0,1)),
 speakers TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX events_date ON events(date,time);
CREATE TABLE registrations (
 id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users, event_id INTEGER NOT NULL REFERENCES events,
 status TEXT NOT NULL DEFAULT 'registered' CHECK(status='registered'), created_at INTEGER NOT NULL DEFAULT(unixepoch()),
 UNIQUE(user_id,event_id)
);
CREATE TABLE qr_codes (
 event_id INTEGER PRIMARY KEY REFERENCES events, timestamp INTEGER NOT NULL, secret_hash TEXT NOT NULL,
 manual_hash TEXT NOT NULL, expires_at INTEGER NOT NULL
);
CREATE TABLE checkins (
 id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users, event_id INTEGER NOT NULL REFERENCES events,
 checked_at INTEGER NOT NULL DEFAULT(unixepoch()), qr_code TEXT NOT NULL, UNIQUE(user_id,event_id)
);
CREATE TABLE courses (
 id INTEGER PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL, mentor TEXT NOT NULL,
 schedule TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'course'
);
CREATE TABLE enrollments (user_id INTEGER REFERENCES users, course_id INTEGER REFERENCES courses, PRIMARY KEY(user_id,course_id));
CREATE TABLE achievements (
 id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users, title TEXT NOT NULL, evidence TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'submitted', created_at INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE TABLE notifications (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users, event_id INTEGER NOT NULL REFERENCES events,
 kind TEXT NOT NULL CHECK(kind IN ('registration','reminder','checkin')), due_at INTEGER NOT NULL,
 lease TEXT, lease_until INTEGER, sent_at INTEGER, UNIQUE(user_id,event_id,kind)
);
CREATE INDEX notifications_due ON notifications(sent_at,due_at);
PRAGMA user_version=1;
