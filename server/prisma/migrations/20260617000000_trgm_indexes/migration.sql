-- Enable the pg_trgm extension for trigram-based GIN indexes.
-- These indexes make `contains` + `mode: "insensitive"` searches over
-- Lnkify.target and Lnkify.title useable on large tables (P1.5).
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS idx_lnkify_target_trgm ON "Lnkify" USING gin ("target" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_lnkify_title_trgm ON "Lnkify" USING gin ("title" gin_trgm_ops);
