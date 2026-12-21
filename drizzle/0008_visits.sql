CREATE TABLE visits (
 at_ms INTEGER NOT NULL,
 session_key TEXT,
 device TEXT NOT NULL,
 browser TEXT NOT NULL,
 referrer TEXT NOT NULL,
 country TEXT NOT NULL,
 bot INTEGER NOT NULL
);
CREATE INDEX visits_time ON visits(at_ms);
