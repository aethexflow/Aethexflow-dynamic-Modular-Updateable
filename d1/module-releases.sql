CREATE TABLE IF NOT EXISTS af_module_releases (module_id TEXT NOT NULL, revision TEXT NOT NULL, manifest TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY(module_id,revision));
CREATE TABLE IF NOT EXISTS af_module_active (module_id TEXT PRIMARY KEY, revision TEXT NOT NULL, FOREIGN KEY(module_id,revision) REFERENCES af_module_releases(module_id,revision));
