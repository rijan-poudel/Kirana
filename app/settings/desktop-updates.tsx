"use client";

import { useEffect, useRef, useState } from "react";
import type { KiranaDesktopAPI } from "@/electron/preload";
import type { UpdateStatus } from "@/electron/update-types";
import { Button } from "@/components/ui/button";
import { readPendingCheckout } from "@/lib/pending-checkout";

function desktopAPI() {
  return (window as Window & { kiranaDesktop?: KiranaDesktopAPI }).kiranaDesktop;
}

export function DesktopUpdates() {
  const [status, setStatus] = useState<UpdateStatus>();
  const [busy, setBusy] = useState<"checking" | "downloading" | "installing" | null>("checking");
  const [error, setError] = useState("");
  const mounted = useRef(false);

  async function check() {
    setBusy("checking");
    setError("");
    try {
      const desktop = desktopAPI();
      const result = desktop?.checkForUpdate
        ? await desktop.checkForUpdate()
        : { ok: true as const, supported: false, installed: "", available: null };
      if (mounted.current) setStatus(result);
    } catch {
      if (mounted.current) setStatus({ ok: false, error: "Could not check for updates. Try again." });
    } finally {
      if (mounted.current) setBusy(null);
    }
  }

  useEffect(() => {
    mounted.current = true;
    void check();
    return () => { mounted.current = false; };
  }, []);

  async function install(version?: string) {
    const desktop = desktopAPI();
    if (!desktop || busy) return;
    if (readPendingCheckout()) {
      setError("Finish the pending checkout at the counter before installing an update.");
      return;
    }
    setBusy("downloading");
    setError("");
    let started = false;
    try {
      const prepared = version
        ? await desktop.prepareUpdate(version).then((result) => result.ok ? { ...result, version } : result)
        : await desktop.prepareUpdateFile();
      if (!mounted.current) return;
      if (!prepared.ok) {
        setError(prepared.error);
        return;
      }
      if (!prepared.version) return;
      if (readPendingCheckout()) {
        setError("Finish the pending checkout at the counter before installing an update.");
        return;
      }
      setBusy("installing");
      const result = await desktop.installUpdate(prepared.version);
      started = result.ok;
      if (!result.ok && mounted.current) setError(result.error);
    } catch {
      if (mounted.current) setError("Could not start the update. Check for updates and try again.");
    } finally {
      if (mounted.current && !started) setBusy(null);
    }
  }

  return (
    <section className="card space-y-3 p-5">
      <h2 className="text-lg font-bold">Kirana updates</h2>
      <p className="text-sm text-ink-muted">Kirana backs up your shop database automatically, installs the update, and reopens the app.</p>
      {status?.ok && status.installed && <p className="text-sm">Installed version {status.installed}</p>}
      {busy && <p role="status" className="text-sm">
        {busy === "checking" ? "Checking for updates…" : busy === "downloading" ? "Downloading and verifying the update…" : "Backing up the database and installing the update…"}
      </p>}
      {status?.ok && !status.supported && (
        <p className="text-sm text-ink-muted">Use the installed Windows desktop app to install updates from here.</p>
      )}
      {status?.ok && status.supported && !status.available && !busy && <p className="text-sm">You’re up to date.</p>}
      {status?.ok && status.available && (
        <Button disabled={busy !== null} onClick={() => { if (status.available) void install(status.available); }}>
          Install update {status.available}
        </Button>
      )}
      {(!status?.ok || status.supported) && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={busy !== null} onClick={() => void check()}>Check again</Button>
          <Button variant="outline" disabled={busy !== null} onClick={() => void install()}>Install update file</Button>
        </div>
      )}
      {(error || status?.ok === false) && <p role="alert" className="text-sm text-danger">{error || (status?.ok === false ? status.error : "")}</p>}
    </section>
  );
}
