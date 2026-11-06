import { headers } from "next/headers";
import os from "node:os";
import QRCode from "qrcode";

/** The LAN address phones on the same WiFi should use — not localhost. */
async function getLanUrl(): Promise<string> {
  const h = await headers();
  // A proxy may append to x-forwarded-host ("a:3000, b:3000"), and an IPv6
  // literal is full of colons of its own — so let the URL parser find the port
  // rather than slicing at the first colon, or the QR code points nowhere.
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000").split(",")[0].trim();
  const proto = (h.get("x-forwarded-proto") ?? "http").split(",")[0].trim();
  let port = "3000";
  try {
    port = new URL(`${proto}://${host}`).port || "3000";
  } catch {
    port = "3000";
  }

  let lanIp: string | null = null;
  for (const nets of Object.values(os.networkInterfaces())) {
    for (const net of nets ?? []) {
      if (net.family === "IPv4" && !net.internal && !lanIp) lanIp = net.address;
    }
  }
  return `${proto}://${lanIp ?? host}${lanIp ? `:${port}` : ""}`;
}

export async function PhoneSetup({ t }: { t: (en: string, ne: string) => string }) {
  const lanUrl = await getLanUrl();
  const isHttps = lanUrl.startsWith("https://");
  let phoneLanUrl = lanUrl;
  if (!isHttps) {
    try {
      const u = new URL(lanUrl);
      phoneLanUrl = `https://${u.hostname}:3443/scan`;
    } catch {
      phoneLanUrl = `https://localhost:3443/scan`;
    }
  } else {
    try {
      const u = new URL(lanUrl);
      phoneLanUrl = `${u.origin}/scan`;
    } catch {
      phoneLanUrl = `${lanUrl}/scan`;
    }
  }
  const [qrDataUrl, phoneQrDataUrl] = await Promise.all([
    QRCode.toDataURL(lanUrl, { margin: 1, width: 180 }),
    QRCode.toDataURL(phoneLanUrl, { margin: 1, width: 180 }),
  ]);

  return (
    <section className="card p-5">
      <h2 className="text-lg font-bold text-foreground">{t("Open on phone", "फोनमा खोल्नुहोस्")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {t("Scan this with the shop phone (same WiFi). For", "पसलको फोनले यो स्क्यान गर्नुहोस् (एउटै WiFi)।")} <strong>{t("camera barcode scanning", "क्यामेरा बारकोड स्क्यान")}</strong>
        {t(", run", "का लागि")}{" "}
        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">npm run phone</code>{" "}
        {t("on the computer and open the", "कम्प्युटरमा चलाएर यसले देखाउने")} <strong>https://</strong>{" "}
        {t("address it prints — browsers hide the camera on http:// addresses.", "ठेगाना खोल्नुहोस् — http:// मा ब्राउजरले क्यामेरा लुकाउँछ।")}
      </p>
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="flex flex-col items-center gap-2 rounded-xl border border-brand/30 p-3 bg-surface text-center shadow-xs">
          <span className="text-xs font-bold text-brand uppercase tracking-wider">{t("Camera Barcode Scanner (HTTPS)", "क्यामेरा बारकोड स्क्यानर (HTTPS)")}</span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={phoneQrDataUrl} alt="Camera scanner QR code" loading="lazy" className="h-32 w-32 rounded-lg border border-border bg-white p-1" />
          <code className="min-w-0 max-w-full break-all rounded bg-muted px-2 py-1 font-mono text-xs font-semibold text-brand">{phoneLanUrl}</code>
          <span className="text-xs text-muted-foreground">{t("Run `npm run phone` on computer", "कम्प्युटरमा `npm run phone` चलाउनुहोस्")}</span>
        </div>
        <div className="flex flex-col items-center gap-2 rounded-xl border border-border/70 p-3 bg-surface text-center">
          <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">{t("Standard Billing (HTTP)", "साधारण बिलिङ (HTTP)")}</span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qrDataUrl} alt="Standard app address QR code" loading="lazy" className="h-32 w-32 rounded-lg border border-border bg-white p-1" />
          <code className="min-w-0 max-w-full break-all rounded bg-muted px-2 py-1 font-mono text-xs">{lanUrl}</code>
          <span className="text-xs text-muted-foreground">{t("Fast billing without camera scanner", "क्यामेरा बिना बिलिङ चल्छ")}</span>
        </div>
      </div>
    </section>
  );
}
