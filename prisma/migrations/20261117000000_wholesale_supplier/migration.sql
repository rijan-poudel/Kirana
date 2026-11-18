-- Keep existing stock denominations and bill history unchanged.
ALTER TABLE "Product" ADD COLUMN "supplierId" TEXT REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Product_supplierId_idx" ON "Product"("supplierId");
UPDATE "Product" SET "supplierId" = (
 SELECT "supplierId" FROM "StockMove" WHERE "StockMove"."productId" = "Product"."id"
 AND "supplierId" IS NOT NULL AND "reason" = 'PURCHASE' ORDER BY "createdAt" DESC, "id" DESC LIMIT 1
);
