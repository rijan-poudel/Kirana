import { execFile, spawn } from "node:child_process";
import { constants } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

export async function stageMacApplication(installer: string, installed: string, version: string) {
  const parent = path.dirname(installed);
  if (!installed.endsWith(".app") || installed.startsWith("/Volumes/") || installed.includes("/AppTranslocation/")) {
    throw new Error("Move Kirana POS to Applications and open it from there before updating.");
  }
  await fs.access(parent, constants.W_OK).catch(() => {
    throw new Error("Kirana can’t replace the app in this folder. Move it to a writable Applications folder, then reopen it.");
  });
  const working = await fs.mkdtemp(path.join(parent, ".kirana-update-"));
  const mount = path.join(working, "disk");
  const staged = path.join(working, "Kirana POS.app");
  let mounted = false;
  let copied = false;
  try {
    await fs.mkdir(mount);
    await run("/usr/bin/hdiutil", ["attach", installer, "-readonly", "-nobrowse", "-mountpoint", mount], { timeout: 120_000 });
    mounted = true;
    const source = path.join(mount, "Kirana POS.app");
    const plist = path.join(source, "Contents", "Info.plist");
    const read = async (key: string) => (await run("/usr/bin/plutil", ["-extract", key, "raw", "-o", "-", plist])).stdout.trim();
    if (await read("CFBundleIdentifier") !== "com.milan.kirana" || await read("CFBundleShortVersionString") !== version) {
      throw new Error("The Mac installer does not contain the expected Kirana version.");
    }
    await run("/usr/bin/ditto", [source, staged], { timeout: 180_000 });
    await run("/usr/bin/codesign", ["--verify", "--deep", staged], { timeout: 60_000 });
    copied = true;
    return { working, staged };
  } finally {
    if (mounted) await run("/usr/bin/hdiutil", ["detach", mount], { timeout: 30_000 }).catch(() => {});
    if (!copied) await fs.rm(working, { recursive: true, force: true }).catch(() => {});
  }
}

export async function launchMacUpdate(
  installed: string, working: string, staged: string, failureFile: string, pid: number,
) {
  // Keep the previous app beside the staged bundle until the replacement is in place.
  const script = `
    i=0
    while kill -0 "$1" 2>/dev/null; do
      i=$((i + 1))
      if [ "$i" -ge 60 ]; then
        printf '%s' 'Kirana did not close in time. Restart the app and retry the update.' > "$5"
        /bin/rm -rf "$4"
        exit 1
      fi
      sleep 1
    done
    previous="$4/previous.app"
    if /bin/mv "$2" "$previous"; then
      if /bin/mv "$3" "$2" && /usr/bin/open -a "$2"; then
        /bin/rm -rf "$4"
        exit 0
      fi
      if [ -e "$2" ]; then /bin/mv "$2" "$4/failed.app"; fi
      /bin/mv "$previous" "$2" || exit 1
    fi
    printf '%s' 'Kirana could not replace the app. The previous version is still installed.' > "$5"
    /usr/bin/open -a "$2"
    /bin/rm -rf "$4"
  `;
  const installer = spawn("/bin/sh", ["-c", script, "kirana-update", String(pid), installed, staged, working, failureFile], {
    detached: true, stdio: "ignore",
  });
  await new Promise<void>((resolve, reject) => {
    installer.once("spawn", resolve);
    installer.once("error", reject);
  });
  installer.unref();
}
