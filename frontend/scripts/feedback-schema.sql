-- The table of the marks visitors send on answers (functions/feedback.ts), in the D1 database bound to the
-- page's project as FEEDBACK_DB. Run once, in the database's console or with Wrangler (docs/OPERATIONS.md).
-- One row per marked answer. No address, no session, nothing of the visitor: `key` is a random value the page
-- made for that one answer, so that a changed mark replaces the first.
CREATE TABLE IF NOT EXISTS feedback (
  key         TEXT PRIMARY KEY,   -- 32 hex characters, made in the browser for one answer
  day         TEXT NOT NULL,      -- the UTC day the mark was stored or last changed, YYYY-MM-DD
  mark        TEXT NOT NULL,      -- up | down
  reasons     TEXT NOT NULL,      -- a JSON list of the reasons ticked (down only)
  note        TEXT NOT NULL,      -- the visitor's note, at most 500 characters: a stranger's text
  question    TEXT NOT NULL,      -- the question as typed
  lang        TEXT NOT NULL,      -- es | en | '' when the page did not know
  mode        TEXT NOT NULL,      -- quick | deep
  writer      TEXT NOT NULL,      -- the model that wrote the answer, when the backend named it
  stored      INTEGER NOT NULL,   -- 1 when the answer was a stored example's
  stored_day  TEXT NOT NULL,      -- the day a stored example's answer was written, or ''
  answer      TEXT NOT NULL,      -- JSON: the sentences shown, each with its sources' ids, and what each id names
  page_commit TEXT NOT NULL,      -- the commit the page was built from, or ''
  follow_up   INTEGER NOT NULL    -- 1 when the question followed another in its conversation; no text of the other
);
CREATE INDEX IF NOT EXISTS feedback_day ON feedback (day);
