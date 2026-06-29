-- DropIndex
DROP INDEX "Lnkify_lnkify_key";

-- CreateIndex
CREATE UNIQUE INDEX "Lnkify_lnkify_domainId_key" ON "Lnkify"("lnkify", "domainId");
