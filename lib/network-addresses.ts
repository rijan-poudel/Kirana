/** Local connection choices for phones, independent of the host's port or VPN. */
type NetworkEntry = { address: string; family: string | number; internal: boolean };

export function lanAddresses(interfaces: Record<string, readonly NetworkEntry[] | undefined>): string[] {
  const candidates: { address: string; rank: number }[] = [];
  for (const [name, entries] of Object.entries(interfaces)) {
    const virtual = /^(utun|tun|tap|bridge|vmnet|vbox|docker|tailscale|wg)/i.test(name);
    const preferred = /^(en\d|eth\d|wi-?fi|ethernet|wlan)/i.test(name);
    for (const entry of entries ?? []) {
      if (entry.internal || (entry.family !== "IPv4" && entry.family !== 4)) continue;
      if (entry.address.startsWith("169.254.") || entry.address.startsWith("127.")) continue;
      candidates.push({ address: entry.address, rank: virtual ? 2 : preferred ? 0 : 1 });
    }
  }
  candidates.sort((a, b) => a.rank - b.rank);
  return [...new Set(candidates.map((entry) => entry.address))];
}

export function phoneConnectionUrls(host: string, protocol: string, address?: string) {
  let base: URL;
  try { base = new URL(`${protocol === "https" ? "https" : "http"}://${host}`); }
  catch { base = new URL("http://localhost:3000"); }
  base.username = "";
  base.password = "";
  base.pathname = "/";
  base.search = "";
  base.hash = "";
  if (address) base.hostname = address;
  const scanner = new URL("/scan", base);
  if (base.protocol !== "https:") {
    scanner.protocol = "https:";
    scanner.port = "3443";
  }
  return { billingUrl: base.origin, scannerUrl: scanner.href };
}
