CREATE INDEX IF NOT EXISTS "Transaction_customerId_createdAt_idx" ON "Transaction"("customerId", "createdAt");
CREATE INDEX IF NOT EXISTS "Transaction_type_createdAt_idx" ON "Transaction"("type", "createdAt");
DROP INDEX IF EXISTS "Transaction_customerId_idx";
