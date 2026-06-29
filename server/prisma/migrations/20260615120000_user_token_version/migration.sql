-- Token versioning: bump to invalidate all outstanding JWTs for a user
-- (password reset / forced logout / account deletion).
ALTER TABLE "User" ADD COLUMN "tokenVersion" INTEGER NOT NULL DEFAULT 0;
