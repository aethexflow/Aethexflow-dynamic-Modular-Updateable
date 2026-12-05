-- Additive migration on AUDIT_DB. Never store raw access codes.
CREATE TABLE IF NOT EXISTS af_memberships (
 id TEXT PRIMARY KEY,
 access_hash TEXT UNIQUE NOT NULL,
 tier TEXT NOT NULL CHECK(tier IN ('creator','pro','enterprise')),
 daily_ai_limit INTEGER NOT NULL CHECK(daily_ai_limit BETWEEN 1 AND 100000),
 expires_at INTEGER NOT NULL,
 revoked INTEGER NOT NULL DEFAULT 0 CHECK(revoked IN (0,1))
);
CREATE TABLE IF NOT EXISTS af_member_scripts (
 member_id TEXT PRIMARY KEY REFERENCES af_memberships(id) ON DELETE CASCADE,
 script TEXT NOT NULL,
 updated_at INTEGER NOT NULL
);
-- Schedule or periodically run in D1:
-- DELETE FROM af_member_scripts WHERE updated_at < unixepoch()*1000-86400000
-- OR member_id IN (SELECT id FROM af_memberships WHERE revoked=1 OR expires_at<=unixepoch()*1000);
