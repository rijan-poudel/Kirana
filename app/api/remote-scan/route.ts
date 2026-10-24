import { NextResponse } from "next/server";

export interface RemoteScanItem {
  id: string;
  barcode: string;
  timestamp: number;
}

declare global {
  // eslint-disable-next-line no-var
  var __remoteScans: RemoteScanItem[] | undefined;
}

const scans: RemoteScanItem[] = (global.__remoteScans ??= []);

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const since = Number(searchParams.get("since") || "0");

  // Prune items older than 2 minutes
  const now = Date.now();
  while (scans.length > 0 && now - scans[0].timestamp > 120000) {
    scans.shift();
  }

  // Filter scans newer than the client's last seen timestamp
  const newScans = scans.filter((s) => s.timestamp > since);

  return NextResponse.json({
    ok: true,
    serverTime: now,
    scans: newScans,
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const barcode = String(body.barcode || "").trim();

    if (!barcode) {
      return NextResponse.json({ ok: false, error: "Empty barcode" }, { status: 400 });
    }

    const item: RemoteScanItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      barcode,
      timestamp: Date.now(),
    };

    scans.push(item);
    if (scans.length > 100) scans.shift();

    return NextResponse.json({ ok: true, item });
  } catch (err) {
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
