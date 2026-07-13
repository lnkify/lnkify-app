-- CreateEnum
CREATE TYPE "PricingInterval" AS ENUM ('MONTHLY', 'ANNUAL');

-- CreateTable
CREATE TABLE "PricingPlan" (
    "id" TEXT NOT NULL,
    "plan" "Plan" NOT NULL,
    "interval" "PricingInterval" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "stripePriceId" TEXT,
    "amountCents" INTEGER NOT NULL,
    "displayPrice" TEXT NOT NULL,
    "displayPerMonth" TEXT NOT NULL,
    "yearlyTotal" TEXT,
    "linkQuota" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "features" TEXT[],
    "badge" TEXT,
    "highlight" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PricingPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefillPack" (
    "id" TEXT NOT NULL,
    "plan" "Plan" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "links" INTEGER NOT NULL,
    "cents" INTEGER NOT NULL,
    "display" TEXT NOT NULL,
    "stripePriceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RefillPack_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PricingPlan_stripePriceId_key" ON "PricingPlan"("stripePriceId");

-- CreateIndex
CREATE INDEX "PricingPlan_active_idx" ON "PricingPlan"("active");

-- CreateIndex
CREATE UNIQUE INDEX "PricingPlan_plan_interval_key" ON "PricingPlan"("plan", "interval");

-- CreateIndex
CREATE UNIQUE INDEX "RefillPack_plan_key" ON "RefillPack"("plan");

-- CreateIndex
CREATE UNIQUE INDEX "RefillPack_stripePriceId_key" ON "RefillPack"("stripePriceId");
