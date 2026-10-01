import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { readBillPhoto } from "@/lib/bill-photos";
import { getPinStatus } from "@/lib/pin";

/** Serves the optional compressed photo stored on disk for a bill record. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  // Scanned vendor bills are part of the locked books — the backup and export
  // endpoints demand the unlock cookie while the PIN is set, and so does this.
  const { pinSet, unlocked } = await getPinStatus();
  if (pinSet && !unlocked) {
    return NextResponse.json({ error: "The books are locked — unlock with the owner PIN first." }, { status: 403 });
  }
  const { id } = await params;
  const bill = await prisma.purchaseBill.findUnique({ where: { id }, select: { photoPath: true } });
  const photo = bill?.photoPath ? readBillPhoto(bill.photoPath) : null;
  if (!photo) {
    return NextResponse.json({ error: "No photo for this bill." }, { status: 404 });
  }
  return new NextResponse(new Uint8Array(photo.bytes), {
    headers: {
      "Content-Type": photo.contentType,
      "Cache-Control": "private, max-age=3600",
    },
  });
}
