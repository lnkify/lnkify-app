-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Lnkify" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "target" TEXT NOT NULL,
    "lnkify" TEXT NOT NULL,
    "enableTracking" BOOLEAN NOT NULL DEFAULT true,
    "hitCount" INTEGER NOT NULL DEFAULT 0,
    "title" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Lnkify_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiKey" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "hashedKey" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "last4" TEXT NOT NULL,
    "lastUsedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ApiKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Hits" (
    "id" TEXT NOT NULL,
    "ip" TEXT NOT NULL,
    "type" TEXT,
    "isp" TEXT,
    "timezoneName" TEXT,
    "timezoneOffset" INTEGER,
    "timezoneId" TEXT,
    "timezoneAbbreviation" TEXT,
    "locationName" TEXT,
    "locationCity" TEXT,
    "locationPostal" TEXT,
    "locationCountryName" TEXT,
    "locationCountryCode" TEXT,
    "locationContinentName" TEXT,
    "locationContinentCode" TEXT,
    "browserName" TEXT,
    "browserVersion" TEXT,
    "OSName" TEXT,
    "OSVersion" TEXT,
    "lnkifyId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Hits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Lnkify_lnkify_key" ON "Lnkify"("lnkify");

-- CreateIndex
CREATE INDEX "Lnkify_userId_idx" ON "Lnkify"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ApiKey_hashedKey_key" ON "ApiKey"("hashedKey");

-- CreateIndex
CREATE INDEX "ApiKey_userId_idx" ON "ApiKey"("userId");

-- CreateIndex
CREATE INDEX "Hits_lnkifyId_createdAt_idx" ON "Hits"("lnkifyId", "createdAt");

-- AddForeignKey
ALTER TABLE "Lnkify" ADD CONSTRAINT "Lnkify_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiKey" ADD CONSTRAINT "ApiKey_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Hits" ADD CONSTRAINT "Hits_lnkifyId_fkey" FOREIGN KEY ("lnkifyId") REFERENCES "Lnkify"("id") ON DELETE CASCADE ON UPDATE CASCADE;
