ALTER TABLE "ReturnRecord" ADD COLUMN "cashShiftId" TEXT;
ALTER TABLE "ReturnRecord" ADD COLUMN "cashShiftRecorded" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "ReturnRecord_cashShiftId_idx" ON "ReturnRecord"("cashShiftId");

-- The first retry-aware refund insert used SQLite CURRENT_TIMESTAMP (UTC text).
-- Prisma date filters bind epoch milliseconds. Preserve the recorded UTC instant.
UPDATE "ReturnRecord"
SET "createdAt" = CAST(strftime('%s', "createdAt") AS INTEGER) * 1000
WHERE "requestFingerprint" IS NOT NULL AND typeof("createdAt") = 'text'
  AND length("createdAt") = 19 AND strftime('%s', "createdAt") IS NOT NULL;
