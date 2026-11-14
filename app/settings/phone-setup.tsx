import { headers } from "next/headers";
import os from "node:os";
import QRCode from "qrcode";
import { lanAddresses, phoneConnectionUrls } from "@/lib/network-addresses";
import { PhoneConnections } from "./phone-connections";

export async function PhoneSetup({ t }: { t: (en: string, ne: string) => string }) {
  const requestHeaders = await headers();
  const host = (requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "localhost:3000").split(",")[0].trim();
  const protocol = (requestHeaders.get("x-forwarded-proto") ?? "http").split(",")[0].trim();
  const addresses = lanAddresses(os.networkInterfaces());
  const choices = await Promise.all((addresses.length ? addresses : [undefined]).map(async (address) => {
    const urls = phoneConnectionUrls(host, protocol, address);
    const [billingQr, scannerQr] = await Promise.all([
      QRCode.toDataURL(urls.billingUrl, { margin: 1, width: 180 }),
      QRCode.toDataURL(urls.scannerUrl, { margin: 1, width: 180 }),
    ]);
    return { address: address ?? t("This computer only", "यो कम्प्युटरमा मात्र"), ...urls, billingQr, scannerQr };
  }));
  return <PhoneConnections choices={choices} hasLanAddress={addresses.length > 0} />;
}
