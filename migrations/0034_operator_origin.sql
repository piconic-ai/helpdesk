-- Rebuild in place. Dropping the parent table would cascade to messages and
-- events even with deferred foreign keys. DROP COLUMN rewrites the rows while
-- preserving numbers, sqlite_sequence, FTS rowids, indexes, triggers and views.
ALTER TABLE conversations ADD COLUMN new_origin TEXT NOT NULL DEFAULT 'email'
  CHECK(new_origin IN ('email','chat','form','operator'));
UPDATE conversations SET new_origin=origin WHERE origin!='email';
ALTER TABLE conversations DROP COLUMN origin;
ALTER TABLE conversations RENAME COLUMN new_origin TO origin;
