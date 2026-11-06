CREATE INDEX IF NOT EXISTS "StockMove_productId_createdAt_idx" ON "StockMove"("productId", "createdAt");
DROP INDEX IF EXISTS "StockMove_productId_idx";
CREATE INDEX IF NOT EXISTS "Transaction_shiftId_createdAt_idx" ON "Transaction"("shiftId", "createdAt");
CREATE INDEX IF NOT EXISTS "DeliveryLog_createdAt_idx" ON "DeliveryLog"("createdAt");
CREATE INDEX IF NOT EXISTS "DeliveryItem_deliveryLogId_idx" ON "DeliveryItem"("deliveryLogId");
CREATE INDEX IF NOT EXISTS "DeliveryItem_productId_idx" ON "DeliveryItem"("productId");
