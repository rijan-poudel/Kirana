import { NextResponse } from "next/server";

export interface RemoteScanItem {
  id: string;
  barcode: string;
  timestamp: number;
}

declare global {
  // `var` is deliberate: these must attach to globalThis across modules.
  var __remoteScans: RemoteScanItem[] | undefined;
  var __remoteScanWatermark: number | undefined;
}

const scans: RemoteScanItem[] = (global.__remoteScans ??= []);

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const since = Number(searchParams.get("since") ?? 0);

  // Prune items older than 2 minutes
  const now = Date.now();
  while (scans.length > 0 && now - scans[0].timestamp > 120000) {
    scans.shift();
  }

  // Filter scans newer than the client's last seen timestamp
  const serverTime = Math.max(now, global.__remoteScanWatermark ?? 0);
  global.__remoteScanWatermark = serverTime;
  const newScans = searchParams.has("start") ? [] : scans.filter((scan) => scan.timestamp > since);

  return NextResponse.json({
    ok: true,
    serverTime,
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

    const timestamp = Math.max(Date.now(), (global.__remoteScanWatermark ?? 0) + 1);
    global.__remoteScanWatermark = timestamp;
    const item: RemoteScanItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      barcode,
      timestamp,
    };

    scans.push(item);
    if (scans.length > 100) scans.shift();

    return NextResponse.json({ ok: true, item });
  } catch (err) {
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
