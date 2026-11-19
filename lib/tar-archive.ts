import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

/**
 * Lightweight, zero-dependency USTAR tar + gzip pack and unpack utility.
 * Guarantees cross-platform archive creation and extraction across macOS and Windows.
 */

interface TarEntry {
  name: string; // Relative path inside archive, e.g. "db/shop.db"
  buffer: Buffer;
  mtime?: Date;
}

/**
 * Creates a 512-byte USTAR header block for a file.
 */
function createHeader(name: string, size: number, mtime: Date = new Date()): Buffer {
  const header = Buffer.alloc(512, 0);

  // Normalize path to POSIX forward slashes
  const normalizedName = name.split(path.sep).join("/");
  header.write(normalizedName.slice(0, 100), 0, 100, "utf-8");

  // File mode: 0644
  header.write("0000644\0", 100, 8, "utf-8");
  // Owner UID / GID: 0
  header.write("0000000\0", 108, 8, "utf-8");
  header.write("0000000\0", 116, 8, "utf-8");

  // Size in octal (11 chars + space or null)
  const sizeOctal = size.toString(8).padStart(11, "0");
  header.write(sizeOctal + " ", 124, 12, "utf-8");

  // Mtime in octal
  const mtimeSeconds = Math.floor(mtime.getTime() / 1000);
  const mtimeOctal = mtimeSeconds.toString(8).padStart(11, "0");
  header.write(mtimeOctal + " ", 136, 12, "utf-8");

  // Checksum field placeholder: 8 spaces
  header.write("        ", 148, 8, "utf-8");

  // Type: regular file '0'
  header.write("0", 156, 1, "utf-8");

  // USTAR magic and version
  header.write("ustar\0", 257, 6, "utf-8");
  header.write("00", 263, 2, "utf-8");

  // Calculate unsigned sum of all bytes in header
  let checksum = 0;
  for (let i = 0; i < 512; i++) {
    checksum += header[i];
  }

  const checksumOctal = checksum.toString(8).padStart(6, "0");
  header.write(checksumOctal + "\0 ", 148, 8, "utf-8");

  return header;
}

/**
 * Packs entries into a gzipped tar archive (.tar.gz).
 */
export function packTarGz(entries: TarEntry[], outputPath: string): void {
  const outDir = path.dirname(outputPath);
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }

  const chunks: Buffer[] = [];

  for (const entry of entries) {
    const header = createHeader(entry.name, entry.buffer.length, entry.mtime || new Date());
    chunks.push(header);
    chunks.push(entry.buffer);

    // Pad content to 512-byte boundary
    const remainder = entry.buffer.length % 512;
    if (remainder > 0) {
      chunks.push(Buffer.alloc(512 - remainder, 0));
    }
  }

  // End of archive: 1024 bytes of zeroes
  chunks.push(Buffer.alloc(1024, 0));

  const tarBuffer = Buffer.concat(chunks);
  const compressed = zlib.gzipSync(tarBuffer, { level: 9 });
  fs.writeFileSync(outputPath, compressed);
}

/**
 * Extracts a gzipped tar archive (.tar.gz) into an output directory.
 * Safely guards against directory traversal attacks.
 */
export function unpackTarGz(archivePath: string, outputDir: string): string[] {
  if (!fs.existsSync(archivePath)) {
    throw new Error(`Archive not found: ${archivePath}`);
  }

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const compressed = fs.readFileSync(archivePath);
  const tarBuffer = zlib.gunzipSync(compressed);

  const extractedFiles: string[] = [];
  let offset = 0;

  while (offset + 512 <= tarBuffer.length) {
    const headerBlock = tarBuffer.subarray(offset, offset + 512);

    // Check for two consecutive null blocks (end of archive)
    if (headerBlock.every((b) => b === 0)) {
      break;
    }

    // Read file name (null-terminated string)
    let nullIdx = headerBlock.indexOf(0, 0);
    if (nullIdx === -1 || nullIdx > 100) nullIdx = 100;
    const rawName = headerBlock.subarray(0, nullIdx).toString("utf-8").trim();

    if (!rawName) {
      offset += 512;
      continue;
    }

    // Read size (octal at offset 124..136)
    const sizeStr = headerBlock.subarray(124, 136).toString("utf-8").trim().replace(/\0/g, "");
    const size = parseInt(sizeStr, 8) || 0;

    offset += 512; // Advance past header

    if (offset + size > tarBuffer.length) {
      throw new Error(`Corrupted archive: truncated file entry for ${rawName}`);
    }

    const fileContent = tarBuffer.subarray(offset, offset + size);

    // Prevent path traversal: ensure extracted path stays within outputDir
    const safeRelPath = path.normalize(rawName).replace(/^(\.\.[\/\\])+/, "");
    const targetPath = path.resolve(outputDir, safeRelPath);

    if (!targetPath.startsWith(path.resolve(outputDir) + path.sep)) {
      throw new Error(`Security violation: Archive entry points outside target directory: ${rawName}`);
    }

    const targetSubDir = path.dirname(targetPath);
    if (!fs.existsSync(targetSubDir)) {
      fs.mkdirSync(targetSubDir, { recursive: true });
    }

    fs.writeFileSync(targetPath, fileContent);
    extractedFiles.push(safeRelPath);

    // Advance offset to next 512-byte boundary
    const padding = size % 512 === 0 ? 0 : 512 - (size % 512);
    offset += size + padding;
  }

  return extractedFiles;
}
