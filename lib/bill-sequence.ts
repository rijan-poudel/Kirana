import { Prisma } from "@prisma/client";
import { padBillNo } from "./bill-number";

import { nepalBsDate } from "./nepal-billing-date";

function saleYear(date: Date) {
  const bs = nepalBsDate(date);
  if (!bs) throw new Error("Sale date is outside the supported Nepali calendar.");
  const start = bs.year - (bs.month < 4 ? 1 : 0);
  return `${start}/${String(start + 1).slice(-2)}`;
}

type Series = "sale" | "purchase";

// On upgrade, recover the highest number from both surviving bills and
// retained void/delete records. Reading a counter preview never reserves it.
function lastIssued(series: Series) {
  const table = series === "sale" ? Prisma.sql`"Transaction"` : Prisma.sql`"PurchaseBill"`;
  const action = series === "sale" ? "void" : "delete_bill";
  return Prisma.sql`COALESCE(
    (SELECT CAST(value AS INTEGER) FROM AppSetting WHERE key = ${"billSequence." + series}),
    (SELECT COALESCE(MAX(CAST(number AS INTEGER)), 0) FROM (
      SELECT billNumber AS number FROM ${table}
      UNION ALL
      SELECT json_extract(CASE WHEN json_valid(detail) THEN detail END, '$.billNumber')
      FROM AuditLog WHERE action = ${action}
    ) WHERE number <> '' AND number NOT GLOB '*[^0-9]*')
  )`;
}

export async function previewNumber(db: Prisma.TransactionClient, series: Series, date = new Date()) {
  if (series === "sale") {
    const year = saleYear(date);
    const counter = await db.appSetting.findUnique({ where: { key: "saleSerial." + year } });
    return year + "-" + padBillNo(Number(counter?.value ?? 0) + 1);
  }
  const [row] = await db.$queryRaw<{ value: bigint }[]>`SELECT ${lastIssued(series)} + 1 AS value`;
  return padBillNo(Number(row.value));
}

// Allocate with one SQLite write in the transaction that creates the bill.
// Failed saves roll back the reservation, and voiding a bill keeps its number.
export async function issueNumber(tx: Prisma.TransactionClient, series: Series, date = new Date()) {
  if (series === "sale") {
    const year = saleYear(date);
    const [serial] = await tx.$queryRaw<{ value: string }[]>`
      INSERT INTO AppSetting (key, value, updatedAt) VALUES (${"saleSerial." + year}, '1', CURRENT_TIMESTAMP)
      ON CONFLICT(key) DO UPDATE SET value = CAST(CAST(value AS INTEGER) + 1 AS TEXT), updatedAt = CURRENT_TIMESTAMP
      RETURNING value`;
    return year + "-" + padBillNo(Number(serial.value));
  }
  const [row] = await tx.$queryRaw<{ value: string }[]>`
    INSERT INTO AppSetting (key, value, updatedAt)
    VALUES (${"billSequence." + series}, CAST(${lastIssued(series)} + 1 AS TEXT), CURRENT_TIMESTAMP)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = excluded.updatedAt
    RETURNING value`;
  return padBillNo(Number(row.value));
}
