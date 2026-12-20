-- UTC+8 calendar days numbered from the Unix epoch.
CREATE TABLE IF NOT EXISTS audience (
  day INTEGER NOT NULL, visitor TEXT NOT NULL, tool TEXT NOT NULL,
  source TEXT NOT NULL, active INTEGER NOT NULL, success INTEGER NOT NULL,
  arrival INTEGER NOT NULL, seen INTEGER NOT NULL,
  PRIMARY KEY(day,visitor,tool)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS audience_recent ON audience(seen);
CREATE INDEX IF NOT EXISTS audience_history ON audience(visitor,day);
CREATE TRIGGER IF NOT EXISTS audience_ttl AFTER INSERT ON audience
BEGIN
  DELETE FROM audience WHERE day < NEW.day - 89;
END;
