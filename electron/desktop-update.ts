import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";

const repository = "rijan-poudel/Kirana";
const downloadBase = `https://github.com/${repository}/releases/download/`;
const latestRelease = `https://api.github.com/repos/${repository}/releases/latest`;
const maxInstallerBytes = 512 * 1024 * 1024;

type Update = { version: string; name: string; installer: string; checksum: string; size: number };
type Release = {
  tag_name?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: { name?: string; browser_download_url?: string; size?: number }[];
};

function versionParts(version: string) {
  const match = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.exec(version);
  return match?.slice(1).map(Number);
}

export function findWindowsUpdate(release: Release, installed: string): Update | null {
  const current = versionParts(installed);
  const tag = typeof release.tag_name === "string" ? release.tag_name : "";
  const version = tag.slice(1);
  const next = tag.startsWith("v") ? versionParts(version) : undefined;
  if (!current || !next || release.draft || release.prerelease) return null;
  const difference = next.findIndex((part, index) => part !== current[index]);
  if (difference === -1 || next[difference] < current[difference]) return null;

  const name = `Kirana-POS-${tag}-Windows-Setup.exe`;
  const assets = Array.isArray(release.assets) ? release.assets : [];
  const installer = assets.find((asset) => asset?.name === name);
  const checksum = assets.find((asset) => asset?.name === "SHA256SUMS.txt");
  const releaseUrl = `${downloadBase}${tag}/`;
  if (installer?.browser_download_url !== releaseUrl + name ||
      checksum?.browser_download_url !== releaseUrl + "SHA256SUMS.txt" ||
      !Number.isSafeInteger(installer.size) || !installer.size || installer.size < 0 || installer.size > maxInstallerBytes ||
      !checksum.size || checksum.size > 16_384) {
    throw new Error("This release does not have a verifiable Windows installer.");
  }
  return { version, name, installer: installer.browser_download_url, checksum: checksum.browser_download_url, size: installer.size };
}

export async function checkWindowsUpdate(installed: string) {
  const response = await fetch(latestRelease, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "Kirana-Desktop" },
    redirect: "error",
    signal: AbortSignal.timeout(12_000),
  });
  if (response.status === 404) throw new Error("No online release is available. Use Install update file for a private release.");
  if (!response.ok) throw new Error("Could not check for updates. Try again later.");
  return findWindowsUpdate(await response.json() as Release, installed);
}

async function fetchAsset(url: string, timeout: number) {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeout) });
  const final = new URL(response.url);
  if (final.protocol !== "https:" || !["github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com"].includes(final.hostname)) {
    throw new Error("The update download did not come from GitHub’s release service.");
  }
  if (!response.ok || !response.body) throw new Error("Could not download the update. Try again.");
  return response;
}

export function installerDigest(manifest: string, installer: string) {
  const hashes = manifest.split(/\r?\n/).flatMap((line) => {
    const match = /^([a-f0-9]{64}) [ *](.+)$/i.exec(line);
    return match?.[2] === installer ? [match[1].toLowerCase()] : [];
  });
  if (hashes.length !== 1) throw new Error("The update’s installer checksum is missing or ambiguous.");
  return hashes[0];
}

async function stageInstaller(
  source: Readable, name: string, size: number, expected: string, directory: string,
) {
  await fs.mkdir(directory, { recursive: true });
  const pending = path.join(directory, "download.partial");
  const installer = path.join(directory, name);
  try {
    const hash = createHash("sha256");
    let received = 0;
    const verify = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        received += chunk.length;
        if (received > size) return callback(new Error("The installer is larger than expected."));
        hash.update(chunk);
        callback(null, chunk);
      },
    });
    await pipeline(source, verify, createWriteStream(pending));
    if (received !== size || hash.digest("hex") !== expected) {
      throw new Error("The installer failed its integrity check. Get a fresh copy of the update.");
    }
    await fs.rename(pending, installer);
    return installer;
  } finally {
    await fs.rm(pending, { force: true }).catch(() => {});
  }
}

export async function downloadWindowsUpdate(update: Update, directory: string) {
  const manifest = await fetchAsset(update.checksum, 20_000);
  const expected = installerDigest(await manifest.text(), update.name);
  const response = await fetchAsset(update.installer, 20 * 60_000);
  const body = response.body as unknown as NodeReadableStream<Uint8Array>;
  return stageInstaller(Readable.fromWeb(body), update.name, update.size, expected, directory);
}

export async function prepareWindowsUpdateFile(file: string, installed: string, directory: string) {
  const name = path.basename(file);
  const version = /^Kirana-POS-v?(\d+\.\d+\.\d+)-Windows-Setup\.exe$/.exec(name)?.[1];
  const current = versionParts(installed);
  const next = version && versionParts(version);
  const difference = current && next ? next.findIndex((part, index) => part !== current[index]) : -1;
  if (!version || !current || !next || difference < 0 || next[difference] < current[difference]) {
    throw new Error("Choose a Kirana Windows installer for a newer version.");
  }
  const manifest = path.join(path.dirname(file), "SHA256SUMS.txt");
  const manifestInfo = await fs.stat(manifest).catch(() => null);
  if (!manifestInfo?.isFile() || manifestInfo.size <= 0 || manifestInfo.size > 16_384) {
    throw new Error("Keep SHA256SUMS.txt beside the Kirana installer, then select the installer again.");
  }
  const info = await fs.stat(file);
  if (!info.isFile() || info.size <= 0 || info.size > maxInstallerBytes) {
    throw new Error("The selected Kirana installer is invalid.");
  }
  const expected = installerDigest(await fs.readFile(manifest, "utf8"), name);
  const installer = await stageInstaller(createReadStream(file), name, info.size, expected, directory);
  return { version, installer };
}
