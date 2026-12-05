CREATE TABLE IF NOT EXISTS free_audit_quota (day TEXT NOT NULL, visitor TEXT NOT NULL, kind TEXT NOT NULL, units INTEGER NOT NULL CHECK(units>=0), PRIMARY KEY(day,visitor,kind));
CREATE INDEX IF NOT EXISTS free_audit_day_kind ON free_audit_quota(day,kind);
