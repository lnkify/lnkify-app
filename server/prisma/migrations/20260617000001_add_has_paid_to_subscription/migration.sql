-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN "hasPaid" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Subscription" ADD COLUMN "hasTrialed" BOOLEAN NOT NULL DEFAULT false;
