ALTER TABLE "Product" ADD COLUMN "archivedAt" DATETIME;
CREATE INDEX "Product_archivedAt_idx" ON "Product"("archivedAt");
