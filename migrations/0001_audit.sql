-- Audit log (src/audit.ts): questions and replies, kept 30 days for the recruitment only.
CREATE TABLE IF NOT EXISTS log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  request_id TEXT NOT NULL,
  label TEXT NOT NULL,
  channel TEXT NOT NULL,
  question TEXT NOT NULL,
  history_turns INTEGER NOT NULL,
  status TEXT NOT NULL,
  answer TEXT NOT NULL,
  unknown INTEGER NOT NULL,
  corrections INTEGER NOT NULL,
  usd REAL NOT NULL,
  ms INTEGER NOT NULL,
  flags TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS log_ts ON log(ts);
