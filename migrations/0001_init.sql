-- id 是同步碼的 SHA-256；資料庫裡不存同步碼本身
CREATE TABLE spaces (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL, backup TEXT, backup_status TEXT);
CREATE TABLE projects (
  space TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, updated_at INTEGER NOT NULL,
  rev INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL,
  PRIMARY KEY (space, id)
);
CREATE TABLE snapshots (
  space TEXT NOT NULL, project TEXT NOT NULL, rev INTEGER NOT NULL, day TEXT NOT NULL,
  name TEXT NOT NULL, data TEXT NOT NULL,
  PRIMARY KEY (space, project, rev)
);
