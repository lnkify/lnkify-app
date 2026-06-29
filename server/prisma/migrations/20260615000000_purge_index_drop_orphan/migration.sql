-- DropColumn: Lnkify.bioLinkId was never read or written (orphaned; the
-- bio-link association lives on Hits.bioLinkId, not Lnkify).
ALTER TABLE "Lnkify" DROP COLUMN "bioLinkId";

-- CreateIndex: support retention purges that filter hits by createdAt across
-- all links (the existing composite index leads with lnkifyId).
CREATE INDEX "Hits_createdAt_idx" ON "Hits"("createdAt");
