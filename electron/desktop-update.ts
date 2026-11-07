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

export type UpdatePlatform = "win32" | "darwin";
export type StagedUpdate = { version: string; installer: string; digest: string };
type Update = { version: string; name: string; installer: string; checksum: string; size: number; checksumSize: number };
type Release = {
  tag_name?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: { id?: number; name?: string; browser_download_url?: string; size?: number }[];
};

function versionParts(version: string) {
  const match = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.exec(version);
  return match?.slice(1).map(Number);
}

export function isNewerVersion(version: string, installed: string) {
  const next = versionParts(version);
  const current = versionParts(installed);
  if (!next || !current) return false;
  const difference = next.findIndex((part, index) => part !== current[index]);
  return difference >= 0 && next[difference] > current[difference];
}

export function updateAssetName(version: string, platform: UpdatePlatform) {
  if (!versionParts(version)) throw new Error("Invalid update version.");
  return platform === "win32" ? `Kirana-POS-v${version}-Windows-Setup.exe` : `Kirana-POS-v${version}-macOS-AppleSilicon.dmg`;
}

export function findWindowsUpdate(release: Release, installed: string): Update | null {
  return findDesktopUpdate(release, installed, "win32");
}

export function findDesktopUpdate(release: Release, installed: string, platform: UpdatePlatform, authenticated = false): Update | null {
  const tag = typeof release.tag_name === "string" ? release.tag_name : "";
  const version = tag.slice(1);
  if (!tag.startsWith("v") || !isNewerVersion(version, installed) || release.draft || release.prerelease) return null;

  const name = updateAssetName(version, platform);
  const assets = Array.isArray(release.assets) ? release.assets : [];
  const installer = assets.find((asset) => asset?.name === name);
  const checksum = assets.find((asset) => asset?.name === "SHA256SUMS.txt");
  const releaseUrl = `${downloadBase}${tag}/`;
  if (installer?.browser_download_url !== releaseUrl + name ||
      checksum?.browser_download_url !== releaseUrl + "SHA256SUMS.txt" ||
      !Number.isSafeInteger(installer.size) || !installer.size || installer.size < 0 || installer.size > maxInstallerBytes ||
      !Number.isSafeInteger(checksum.size) || !checksum.size || checksum.size < 0 || checksum.size > 16_384) {
    throw new Error(platform === "win32" ? "This release does not have a verifiable Windows installer." : "This release does not have a verifiable Mac installer.");
  }
  const assetUrl = (asset: typeof installer) => {
    if (!authenticated) return asset.browser_download_url!;
    if (!Number.isSafeInteger(asset.id) || !asset.id || asset.id < 1) throw new Error("This release has an invalid download reference.");
    return `https://api.github.com/repos/${repository}/releases/assets/${asset.id}`;
  };
  return { version, name, installer: assetUrl(installer), checksum: assetUrl(checksum), size: installer.size, checksumSize: checksum.size };
}

export async function checkDesktopUpdate(installed: string, platform: UpdatePlatform, token?: string) {
  const response = await fetch(latestRelease, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "Kirana-Desktop", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    redirect: "error",
    signal: AbortSignal.timeout(12_000),
  });
  if ([401, 403, 404].includes(response.status)) {
    if (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0") {
      throw new Error("GitHub is limiting update checks. Kirana will retry later.");
    }
    throw new UpdateAccessError(token ? "GitHub rejected this update connection. Check the token and its repository access." : "Connect to GitHub once to download updates from Kirana’s private release feed.");
  }
  if (!response.ok) throw new Error("Could not check for updates. Kirana will retry later.");
  return findDesktopUpdate(await response.json() as Release, installed, platform, Boolean(token));
}

export class UpdateAccessError extends Error {}

async function fetchAsset(url: string, timeout: number, token?: string) {
  const signal = AbortSignal.timeout(timeout);
  for (let redirects = 0; redirects < 5; redirects += 1) {
    const target = new URL(url);
    if (target.protocol !== "https:" || target.port || target.username || target.password ||
        !["api.github.com", "github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com"].includes(target.hostname)) {
      throw new Error("The update download did not come from GitHub’s release service.");
    }
    const authenticatedAsset = target.origin === "https://api.github.com" &&
      target.pathname.startsWith(`/repos/${repository}/releases/assets/`);
    const response = await fetch(url, {
      signal, redirect: "manual",
      headers: { "User-Agent": "Kirana-Desktop", ...(authenticatedAsset && token ? {
        Authorization: `Bearer ${token}`, Accept: "application/octet-stream",
      } : {}) },
    });
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel();
      url = new URL(location, target).href;
      continue;
    }
    if (!response.ok || !response.body) throw new Error("Could not download the update. Kirana will retry.");
    return response;
  }
  throw new Error("The update download redirected too many times.");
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

export async function verifyStagedUpdate(update: StagedUpdate) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(update.installer)) hash.update(chunk);
  if (hash.digest("hex") !== update.digest) throw new Error("The downloaded update changed. Download it again before restarting.");
}

export async function downloadDesktopUpdate(update: Update, directory: string, token?: string): Promise<StagedUpdate> {
  const manifest = await fetchAsset(update.checksum, 20_000, token);
  const decoder = new TextDecoder();
  let manifestText = "";
  let bytes = 0;
  const reader = manifest.body!.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > update.checksumSize) throw new Error("The update checksum file is larger than expected.");
      manifestText += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const digest = installerDigest(manifestText + decoder.decode(), update.name);
  const staged = { version: update.version, installer: path.join(directory, update.name), digest };
  if (await verifyStagedUpdate(staged).then(() => true, () => false)) return staged;
  const response = await fetchAsset(update.installer, 20 * 60_000, token);
  const body = response.body as unknown as NodeReadableStream<Uint8Array>;
  await stageInstaller(Readable.fromWeb(body), update.name, update.size, digest, directory);
  return staged;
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
  return { version, installer, digest: expected };
}
