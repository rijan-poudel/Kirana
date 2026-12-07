"use server";

import { StockBalanceError } from "@/lib/stock-balance";
import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { postStockMovement, StockMovementValidationError, type StockMovementInput } from "@/lib/stock-movement";
import type { ActionResult } from "@/lib/types";
import { errorMessage } from "@/lib/utils";

export async function saveStockMovement(input: StockMovementInput): Promise<ActionResult<{ lines: number; duplicate: boolean }>> {
  try {
    const data = await prisma.$transaction(tx => postStockMovement(tx, input));
    // Cache refresh failure must not turn a committed movement into a failed save.
    try {
      for (const path of ["/", "/inventory/overview", "/inventory", "/inventory/history", "/inventory/move", "/count", "/reorder", "/reports"]) revalidatePath(path);
    } catch (error) { console.error("Stock movement cache refresh failed", error); }
    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: errorMessage(error), code: (error instanceof StockMovementValidationError || error instanceof StockBalanceError) ? "STOCK_MOVEMENT_REFUSED" : "STOCK_MOVEMENT_UNCERTAIN" };
  }
}
