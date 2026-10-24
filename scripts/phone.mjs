#!/usr/bin/env node
/**
 * Phone access with HTTPS — required for camera barcode scanning.
 *
 *   npm run phone           → dev server + HTTPS proxy
 *   npm run phone -- --prod → `next start` + HTTPS proxy (after `next build`)
 *
 * Why this exists: browsers only expose the camera on secure origins. Over the
 * shop WiFi the phone opens http://192.168.x.x:PORT, which is NOT secure, so
 * `navigator.mediaDevices` doesn't even exist and scanning can never work.
 * This script fronts the app with an HTTPS certificate so the phone can open
 * https://<LAN-IP>:3443 and use the camera directly.
 */
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PHONE_PORT = Number(process.env.PHONE_PORT || 3443);
const CERT_DIR = process.env.CERT_DIR || path.join(root, "certs");
const KEY_PATH = path.join(CERT_DIR, "phone-key.pem");
const CERT_PATH = path.join(CERT_DIR, "phone-cert.pem");

function getLocalIps() {
  const pinned = process.env.PHONE_LAN_IP;
  if (pinned) return [pinned];
  const ips = [];
  for (const nets of Object.values(os.networkInterfaces())) {
    for (const net of nets ?? []) {
      if (net.family === "IPv4" && !net.internal) ips.push(net.address);
    }
  }
  return ips.length > 0 ? Array.from(new Set(ips)) : ["127.0.0.1"];
}

function lanIp() {
  return getLocalIps()[0] || "localhost";
}

function ensureCerts(ips) {
  fs.mkdirSync(CERT_DIR, { recursive: true });

  let needNewCert = false;
  if (fs.existsSync(KEY_PATH) && fs.existsSync(CERT_PATH)) {
    try {
      const certRaw = fs.readFileSync(CERT_PATH);
      const cert = new crypto.X509Certificate(certRaw);
      const now = Date.now();
      const validTo = new Date(cert.validTo).getTime();
      const validFrom = new Date(cert.validFrom).getTime();

      // Check if expired or not yet valid
      if (now >= validTo || now < validFrom) {
        needNewCert = true;
      }
      // Apple and modern Android enforce max 398 days validity for TLS server certs
      const durationDays = (validTo - validFrom) / (1000 * 60 * 60 * 24);
      if (durationDays > 398) {
        needNewCert = true;
      }
      // Check if all detected local IPs are present in subjectAltName
      const san = cert.subjectAltName || "";
      for (const ip of ips) {
        if (!san.includes(`IP Address:${ip}`) && !san.includes(`IP:${ip}`)) {
          needNewCert = true;
          break;
        }
      }
    } catch {
      needNewCert = true;
    }
  } else {
    needNewCert = true;
  }

  if (!needNewCert) return;

  // mkcert, when installed, issues a certificate signed by a local CA the
  // computer trusts.
  const mkcert = spawnSyncSafe("mkcert", ["-CAROOT"]);
  if (mkcert.status === 0) {
    console.log("mkcert found — generating a locally-trusted certificate…");
    const made = spawnSyncSafe("mkcert", [
      "-cert-file", CERT_PATH,
      "-key-file", KEY_PATH,
      "localhost", "127.0.0.1", ...ips,
    ]);
    if (made.status === 0) {
      const caRoot = (mkcert.stdout || "").trim();
      console.log("  Root CA installed. Transfer " + caRoot + "/rootCA.pem to phone if warning-free access is desired.");
      return;
    }
    console.log("  mkcert failed — falling back to self-signed certificate.");
  }

  console.log("Generating a mobile-compatible SSL certificate for " + ips.join(", ") + "…");
  const sanList = ["DNS:localhost", "IP:127.0.0.1", ...ips.map((ip) => `IP:${ip}`)].join(",");
  // -days 365: complies with Apple and Android 398-day maximum validity limit
  let result = spawnSyncSafe(
    "openssl",
    [
      "req", "-x509", "-newkey", "rsa:2048", "-nodes",
      "-keyout", KEY_PATH, "-out", CERT_PATH,
      "-days", "365", "-subj", "/CN=Milan Grocery Phone",
      "-addext", `subjectAltName=${sanList}`,
      "-addext", "basicConstraints=critical,CA:FALSE",
      "-addext", "keyUsage=digitalSignature,keyEncipherment",
      "-addext", "extendedKeyUsage=serverAuth",
    ],
  );
  if (result.status !== 0) {
    // Fallback for older openssl versions that do not accept multiple -addext flags
    result = spawnSyncSafe(
      "openssl",
      [
        "req", "-x509", "-newkey", "rsa:2048", "-nodes",
        "-keyout", KEY_PATH, "-out", CERT_PATH,
        "-days", "365", "-subj", "/CN=Milan Grocery Phone",
        "-addext", `subjectAltName=${sanList}`,
      ],
    );
  }
  if (result.status !== 0) {
    console.error("Could not run openssl to create the certificate. Install openssl and retry.");
    console.error(result.stderr || result.error?.message || "");
    process.exit(1);
  }
}

function spawnSyncSafe(cmd, args) {
  try {
    return spawnSync(cmd, args, { cwd: root, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" });
  } catch (error) {
    return { status: 1, error, stderr: "" };
  }
}

function portFree(port) {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once("error", () => resolve(false));
    probe.once("listening", () => probe.close(() => resolve(true)));
    probe.listen(port, "127.0.0.1");
  });
}

function waitUntilResponsive(url, timeoutMs) {
  const started = Date.now();
  return new Promise((resolve) => {
    const tick = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve(true);
      });
      req.once("error", () => {
        req.destroy();
        if (Date.now() - started > timeoutMs) resolve(false);
        else setTimeout(tick, 500);
      });
    };
    tick();
  });
}

/** One-shot check: does an HTTP server answer at this URL right now? */
function responds(url) {
  return waitUntilResponsive(url, 1500);
}

let childProcess = null;

function cleanup() {
  if (childProcess && !childProcess.killed) {
    try {
      childProcess.kill("SIGTERM");
    } catch {
      /* ignore */
    }
  }
}

process.on("SIGINT", () => {
  cleanup();
  process.exit(0);
});
process.on("SIGTERM", () => {
  cleanup();
  process.exit(0);
});
process.on("exit", cleanup);

async function main() {
  const prod = process.argv.includes("--prod");
  const ips = getLocalIps();
  const primaryIp = ips[0];
  ensureCerts(ips);

  let upstream = process.env.UPSTREAM || "http://127.0.0.1:3000";
  const upstreamUrl = new URL(upstream);

  // If something already answers upstream, reuse it. If the port is mid-bind
  // (a server started at the same moment), wait for it instead of racing it.
  if (await responds(upstream)) {
    console.log(`Reusing the app server already running on ${upstream}`);
  } else if (!(await portFree(Number(upstreamUrl.port || 80)))) {
    const ready = await waitUntilResponsive(upstream, 30000);
    if (!ready) {
      console.error(`Something occupies ${upstream} but does not answer. Stop it or set UPSTREAM.`);
      process.exit(1);
    }
    console.log(`Reusing the app server that just came up on ${upstream}`);
  } else {
    childProcess = spawn(
      process.platform === "win32" ? "npx.cmd" : "npx",
      ["next", prod ? "start" : "dev", "-H", "127.0.0.1", "-p", upstreamUrl.port],
      { cwd: root, stdio: "inherit", env: process.env },
    );
    childProcess.on("exit", (code) => {
      childProcess = null;
      process.exit(code ?? 0);
    });
    console.log(`Starting Next ${prod ? "production" : "dev"} server on ${upstream}…`);
    const ready = await waitUntilResponsive(upstream, 120000);
    if (!ready) {
      console.error("The Next server did not become ready in time. Check the output above.");
      process.exit(1);
    }
  }

  const proxy = https.createServer(
    { key: fs.readFileSync(KEY_PATH), cert: fs.readFileSync(CERT_PATH) },
    (req, res) => {
      const target = new URL(req.url ?? "/", upstream);
      const clientHost = req.headers.host || `${primaryIp}:${PHONE_PORT}`;

      // Forward headers:
      // Keep client host so Next.js matches Origin for Server Actions without CSRF mismatch.
      const headers = {
        ...req.headers,
        host: clientHost,
        "x-forwarded-host": clientHost,
        "x-forwarded-proto": "https",
        "x-forwarded-for": req.socket.remoteAddress || "127.0.0.1",
      };

      const forwarded = http.request(
        target,
        { method: req.method, headers },
        (up) => {
          res.writeHead(up.statusCode ?? 502, up.headers);
          up.pipe(res);
        },
      );

      forwarded.on("error", () => {
        if (!res.headersSent) {
          res.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
          res.end("The app server is starting or not responding. Please refresh in a moment.");
        } else {
          res.destroy();
        }
      });

      res.on("close", () => {
        if (!res.writableEnded) {
          forwarded.destroy();
        }
      });

      req.pipe(forwarded);
    },
  );

  // Next dev uses WebSockets for fast-refresh — tunnel upgrades cleanly
  proxy.on("upgrade", (req, clientSocket, head) => {
    const target = new URL(req.url ?? "/", upstream);
    const clientHost = req.headers.host || `${primaryIp}:${PHONE_PORT}`;
    const upstreamSocket = net.connect(
      Number(upstreamUrl.port || 80),
      upstreamUrl.hostname,
      () => {
        const headers = {
          ...req.headers,
          host: upstreamUrl.host,
          "x-forwarded-host": clientHost,
          "x-forwarded-proto": "https",
        };
        const lines = [
          `GET ${target.pathname}${target.search} HTTP/1.1`,
          ...Object.entries(headers).map(([k, v]) => `${k}: ${v}`),
        ];
        upstreamSocket.write(lines.join("\r\n") + "\r\n\r\n");
        if (head?.length) upstreamSocket.write(head);
        upstreamSocket.pipe(clientSocket);
        clientSocket.pipe(upstreamSocket);
      },
    );
    upstreamSocket.on("error", () => clientSocket.destroy());
    clientSocket.on("error", () => upstreamSocket.destroy());
  });

  await new Promise((resolve, reject) => {
    proxy.once("error", reject);
    proxy.listen(PHONE_PORT, "0.0.0.0", resolve);
  });

  const scannerUrl = `https://${primaryIp}:${PHONE_PORT}/scan`;
  const fullPosUrl = `https://${primaryIp}:${PHONE_PORT}`;
  const desktopUrl = `https://localhost:${PHONE_PORT}`;

  let qrAscii = "";
  try {
    const QRCode = (await import("qrcode")).default;
    qrAscii = await QRCode.toString(scannerUrl, { type: "terminal", small: true });
  } catch {
    /* qrcode display optional */
  }

  console.log("");
  if (qrAscii) {
    console.log("  Scan this QR code with your phone camera to open the Barcode Scanner:");
    console.log(qrAscii);
  }
  console.log("  ┌───────────────────────────────────────────────────────────────┐");
  console.log(`  │  📱 Phone Barcode Scanner:  ${scannerUrl.padEnd(34)}│`);
  console.log(`  │  🛒 Full POS on Phone:      ${fullPosUrl.padEnd(34)}│`);
  console.log(`  │  💻 This computer:          ${desktopUrl.padEnd(34)}│`);
  console.log("  └───────────────────────────────────────────────────────────────┘");
  console.log("");
  console.log("  Instructions for Phone Camera Barcode Scanning:");
  console.log("  1. Point your phone camera at the QR code above or open the Phone Scanner URL.");
  console.log("  2. When the certificate warning appears (expected for local HTTPS):");
  console.log(`     - Chrome: tap 'Advanced' → 'Proceed to ${primaryIp} (unsafe)'`);
  console.log("     - Safari: tap 'Show Details' → 'visit this website'");
  console.log("  3. The phone camera scanner opens immediately!");
  console.log("     - Any item scanned on the phone is beamed instantly to the PC Counter bill!");
  console.log("");
}

main().catch((error) => {
  cleanup();
  console.error(error);
  process.exit(1);
});
