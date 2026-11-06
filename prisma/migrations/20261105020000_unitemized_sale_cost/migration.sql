ALTER TABLE "Transaction" ADD COLUMN "unitemizedCost" REAL;

-- Earlier settlements saved the owner's declared cost in the pricing audit.
-- Recover it only for matching sales that still have no product lines.
WITH pricing_entries AS (
  SELECT CASE WHEN json_valid("detail") THEN "detail" END AS detail
  FROM "AuditLog"
  WHERE "action" = 'pricing_sale'
),
declared_costs AS (
  SELECT json_extract(detail, '$.transactionId') AS sale_id,
         MAX(json_extract(detail, '$.declaredCost')) AS cost
  FROM pricing_entries
  WHERE json_type(detail, '$.declaredCost') IN ('integer', 'real')
    AND json_extract(detail, '$.declaredCost') > 0
  GROUP BY sale_id
)
UPDATE "Transaction"
SET "unitemizedCost" = declared_costs.cost
FROM declared_costs
WHERE "Transaction"."id" = declared_costs.sale_id
  AND "Transaction"."type" IN ('RETAIL', 'WHOLESALE')
  AND NOT EXISTS (
    SELECT 1 FROM "TransactionItem" WHERE "transactionId" = "Transaction"."id"
  );
