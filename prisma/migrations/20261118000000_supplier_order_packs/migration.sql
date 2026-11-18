-- Existing orders retain their exact base quantities. New orders also keep the entered pack size.
ALTER TABLE "SupplierOrderLine" ADD COLUMN "unitName" TEXT NOT NULL DEFAULT '';
ALTER TABLE "SupplierOrderLine" ADD COLUMN "unitFactor" REAL NOT NULL DEFAULT 1;
