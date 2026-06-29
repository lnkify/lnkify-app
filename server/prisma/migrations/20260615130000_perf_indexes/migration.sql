-- Hot-path indexes (P2.9).
-- Custom-domain link lookups (lnkify, domainId) and domain detach/cascade.
CREATE INDEX "Lnkify_domainId_idx" ON "Lnkify"("domainId");

-- Active-key lookups per user (auth + key list). Replaces the standalone
-- userId index, which the compound covers as a prefix.
DROP INDEX "ApiKey_userId_idx";
CREATE INDEX "ApiKey_userId_revokedAt_idx" ON "ApiKey"("userId", "revokedAt");
