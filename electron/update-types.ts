export type UpdateStatus = {
  installed: string;
  phase: "unsupported" | "idle" | "checking" | "downloading" | "ready" | "installing" | "connection-required" | "error";
  version?: string;
  message?: string;
  canChooseFile?: boolean;
};

export type UpdateAction = { ok: true } | { ok: false; error: string };

export type LocalUpdateAction = { ok: true; version: string | null } | { ok: false; error: string };
