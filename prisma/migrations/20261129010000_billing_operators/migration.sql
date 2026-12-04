CREATE TABLE "BillingOperator" (
  "id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL, "pinHash" TEXT NOT NULL,
  "salt" TEXT NOT NULL, "failures" INTEGER NOT NULL DEFAULT 0,
  "lockedUntil" DATETIME, "disabled" BOOLEAN NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX "BillingOperator_name_key" ON "BillingOperator"("name");
CREATE TABLE "BillingSession" (
  "tokenHash" TEXT NOT NULL PRIMARY KEY, "operatorId" TEXT NOT NULL, "expiresAt" DATETIME NOT NULL,
  FOREIGN KEY ("operatorId") REFERENCES "BillingOperator"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "BillingSession_operatorId_idx" ON "BillingSession"("operatorId");
ALTER TABLE "Transaction" ADD COLUMN "cancelledBy" TEXT;
ALTER TABLE "Transaction" ADD COLUMN "operatorVerified" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Transaction" ADD COLUMN "printOperatorVerified" BOOLEAN NOT NULL DEFAULT false;
