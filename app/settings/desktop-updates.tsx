"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/form-field";
import { Input } from "@/components/ui/input";
import { desktopAPI, desktopUpdateMessage, useDesktopUpdate } from "@/hooks/use-desktop-update";

export function DesktopUpdates() {
  const { status, error, setError, check, restart } = useDesktopUpdate();
  const [token, setToken] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [connectionOpen, setConnectionOpen] = useState(false);
  const busy = connecting || choosing || status?.phase === "checking" || status?.phase === "downloading" || status?.phase === "installing";

  async function connect(event: FormEvent) {
    event.preventDefault();
    if (!token.trim() || busy) return;
    setConnecting(true);
    setError("");
    try {
      const result = await desktopAPI()?.connectUpdates(token);
      if (!result?.ok) setError(result?.error || "Couldn’t connect to GitHub.");
      else {
        setToken("");
        setConnectionOpen(false);
      }
    } catch {
      setError("Couldn’t connect to GitHub. Try again.");
    } finally {
      setConnecting(false);
    }
  }

  async function chooseFile() {
    setChoosing(true);
    setError("");
    try {
      const result = await desktopAPI()?.prepareUpdateFile();
      if (!result?.ok) setError(result?.error || "Couldn’t verify the installer.");
    } catch {
      setError("Couldn’t verify the installer.");
    } finally {
      setChoosing(false);
    }
  }

  return (
    <section className="surface-card space-y-4 p-5">
      <div>
        <h2 className="text-lg font-bold">Kirana updates</h2>
        {status?.installed && <p className="text-sm text-ink-muted">Installed version {status.installed}</p>}
      </div>
      <p role="status" className="text-sm">{desktopUpdateMessage(status)}</p>
      {status && status.phase !== "unsupported" && (
        <>
          <p className="text-sm text-ink-muted">Kirana downloads updates in the background and backs up your database before installing.</p>
          <div className="flex flex-wrap gap-2">
            {status.phase === "ready" && status.version && (
              <Button onClick={() => void restart(status.version!)} disabled={busy}>Restart to update</Button>
            )}
            <Button variant="outline" disabled={busy} onClick={() => void check()}>Check for updates</Button>
            {status.canChooseFile && <Button variant="ghost" disabled={busy} onClick={() => void chooseFile()}>Choose installer file</Button>}
            {status.phase !== "connection-required" && (
              <Button variant="ghost" disabled={busy} aria-expanded={connectionOpen}
                onClick={() => setConnectionOpen(!connectionOpen)}>GitHub connection</Button>
            )}
          </div>
          {(connectionOpen || status.phase === "connection-required") && (
            <form onSubmit={connect} className="max-w-md space-y-3 rounded-xl border border-border p-4">
              <FormField label="GitHub update token" htmlFor="kirana-update-token"
                hint="Use a fine-grained token scoped to the Kirana repository with Contents read access. Kirana encrypts it on this device.">
                <Input id="kirana-update-token" type="password" autoComplete="off" spellCheck={false} value={token}
                  onChange={(event) => setToken(event.target.value)} required />
              </FormField>
              <Button type="submit" disabled={busy || !token.trim()}>{connecting ? "Connecting…" : "Connect updates"}</Button>
            </form>
          )}
        </>
      )}
      {(error || (status?.phase === "ready" && status.message)) && <p role="alert" className="text-sm text-danger">{error || status?.message}</p>}
    </section>
  );
}
