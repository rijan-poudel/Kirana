import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";

// Explicit path required: never infer a production or hosted database.
const path = process.argv[2];
if (!path) {
  console.error("Usage: node scripts/audit-stock-ledger.mjs /path/to/local/copy.db");
  process.exit(2);
}
const db = new DatabaseSync(resolve(path), { readOnly: true });
try {
  db.exec("PRAGMA query_only = ON; BEGIN");
  const result = db.prepare(`
    WITH ledger AS (
      SELECT productId, SUM(delta) AS delta, COUNT(*) AS moves,
             SUM(CASE WHEN reason = 'OPENING' THEN 1 ELSE 0 END) AS openingMoves
      FROM StockMove GROUP BY productId
    )
    SELECT COUNT(*) AS products,
      COALESCE(SUM(CASE WHEN p.stockQuantity < 0 THEN 1 ELSE 0 END),0) AS negativeBalances,
      COALESCE(SUM(CASE WHEN ABS(p.stockQuantity*100-ROUND(p.stockQuantity*100)) > 0.000001 THEN 1 ELSE 0 END),0) AS subCentUnitBalances,
      COALESCE(SUM(CASE WHEN COALESCE(l.openingMoves,0)=0 THEN 1 ELSE 0 END),0) AS withoutOpeningMovement,
      COALESCE(SUM(CASE WHEN ABS(p.stockQuantity - COALESCE(l.delta,0)) > 0.000001 THEN 1 ELSE 0 END),0) AS balanceLedgerDifferences,
      COALESCE(SUM(CASE WHEN p.stockQuantity > 0 AND p.costPrice <= 0 THEN 1 ELSE 0 END),0) AS stockWithoutKnownCost
    FROM Product p LEFT JOIN ledger l ON l.productId=p.id
  `).get();
  const precision = db.prepare("SELECT COUNT(*) AS subCentUnitMoves FROM StockMove WHERE ABS(delta*100-ROUND(delta*100)) > 0.000001").get();
  console.log(JSON.stringify({ ...result, ...precision }, null, 2));
  console.log("Differences are review candidates, not proof of corruption (legacy starting balances may predate the ledger). No data changed.");
  db.exec("ROLLBACK");
} finally { db.close(); }
