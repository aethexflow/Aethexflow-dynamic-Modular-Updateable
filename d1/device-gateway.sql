-- Apply to the existing AUDIT_DB. Provision one-use enrollment codes offline.
CREATE TABLE IF NOT EXISTS aethi_device_sessions (
 enrollment_hash TEXT PRIMARY KEY,
 enrollment_expires INTEGER NOT NULL,
 device_hash TEXT UNIQUE,
 controller_hash TEXT UNIQUE,
 session_expires INTEGER NOT NULL DEFAULT 0,
 revoked INTEGER NOT NULL DEFAULT 0,
 revision INTEGER NOT NULL DEFAULT 0,
 goal TEXT NOT NULL DEFAULT '',
 desired TEXT NOT NULL DEFAULT 'idle',
 report TEXT NOT NULL DEFAULT 'idle',
 heartbeat INTEGER NOT NULL DEFAULT 0,
 updated INTEGER NOT NULL DEFAULT 0
);
-- Periodic retention (run after 24 hours):
-- DELETE FROM aethi_device_sessions WHERE (device_hash IS NULL AND enrollment_expires < unixepoch()*1000) OR (device_hash IS NOT NULL AND session_expires < (unixepoch()-86400)*1000);
