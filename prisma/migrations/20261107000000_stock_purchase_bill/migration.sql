ALTER TABLE "StockMove" ADD COLUMN "purchaseBillId" TEXT REFERENCES "PurchaseBill"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "StockMove_purchaseBillId_idx" ON "StockMove"("purchaseBillId");
