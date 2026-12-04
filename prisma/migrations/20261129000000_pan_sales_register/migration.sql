ALTER TABLE "Transaction" ADD COLUMN "cancelledAt" DATETIME;
ALTER TABLE "Transaction" ADD COLUMN "cancelReason" TEXT;
ALTER TABLE "Transaction" ADD COLUMN "receiptSnapshot" TEXT;
ALTER TABLE "Transaction" ADD COLUMN "printCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Customer" ADD COLUMN "pan" TEXT;
ALTER TABLE "Transaction" ADD COLUMN "lastPrintAt" DATETIME;
ALTER TABLE "Transaction" ADD COLUMN "lastPrintedBy" TEXT;
