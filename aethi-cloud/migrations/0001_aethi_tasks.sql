CREATE TABLE IF NOT EXISTS aethi_tasks (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  command TEXT NOT NULL,
  input TEXT,
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  result TEXT,
  error TEXT,
  lease_id TEXT,
  lease_until INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS aethi_tasks_account ON aethi_tasks (account_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS aethi_tasks_cleanup ON aethi_tasks (updated_at);
