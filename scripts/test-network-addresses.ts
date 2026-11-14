import assert from "node:assert/strict";
import { lanAddresses, phoneConnectionUrls } from "../lib/network-addresses.ts";

assert.deepEqual(lanAddresses({
  utun0: [{ address: "10.5.0.2", family: "IPv4", internal: false }],
  lo0: [{ address: "127.0.0.1", family: "IPv4", internal: true }],
  en0: [{ address: "192.168.1.5", family: "IPv4", internal: false }, { address: "fe80::1", family: "IPv6", internal: false }],
  Ethernet: [{ address: "169.254.2.1", family: "IPv4", internal: false }, { address: "192.168.1.5", family: "IPv4", internal: false }],
}), ["192.168.1.5", "10.5.0.2"]);
assert.deepEqual(phoneConnectionUrls("localhost:3000", "http", "192.168.1.5"), { billingUrl: "http://192.168.1.5:3000", scannerUrl: "https://192.168.1.5:3443/scan" });
assert.deepEqual(phoneConnectionUrls("shop.local", "https", "192.168.1.5"), { billingUrl: "https://192.168.1.5", scannerUrl: "https://192.168.1.5/scan" });
assert.deepEqual(phoneConnectionUrls("shop.local", "http", "192.168.1.5"), { billingUrl: "http://192.168.1.5", scannerUrl: "https://192.168.1.5:3443/scan" });
assert.deepEqual(phoneConnectionUrls("[::1]:3443", "https"), { billingUrl: "https://[::1]:3443", scannerUrl: "https://[::1]:3443/scan" });
assert.equal(phoneConnectionUrls("bad host", "invalid").billingUrl, "http://localhost:3000");
console.log("phone connection URLs: all checks passed");
