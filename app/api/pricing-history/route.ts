import { assertBooksUnlocked } from "@/lib/pin";
import prisma from "@/lib/prisma";

const actions = ["pricing_sale", "pricing_discarded", "edit_bill", "void", "return"];

export async function GET() {
  const guard = await assertBooksUnlocked();
  if (!guard.ok) return new Response(guard.error, { status: 403 });

  const encoder = new TextEncoder();
  let after: string | undefined;
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const entries = await prisma.auditLog.findMany({
        where: { action: { in: actions }, id: after ? { gt: after } : undefined },
        orderBy: { id: "asc" },
        take: 200,
        select: { id: true, action: true, detail: true, createdAt: true },
      });
      if (entries.length === 0) {
        controller.close();
        return;
      }
      after = entries[entries.length - 1].id;
      controller.enqueue(encoder.encode(entries.map(({ id, action, detail, createdAt }) =>
        JSON.stringify({ id, event: action, timestamp: createdAt, data: detail ? JSON.parse(detail) : null }),
      ).join("\n") + "\n"));
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson",
      "Content-Disposition": 'attachment; filename="kirana-pricing-history.ndjson"',
      "Cache-Control": "no-store",
    },
  });
}
