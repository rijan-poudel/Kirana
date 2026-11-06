export type UpdateStatus =
  | { ok: true; installed: string; available: string | null; supported: boolean }
  | { ok: false; error: string };

export type UpdateAction = { ok: true } | { ok: false; error: string };

export type LocalUpdateAction = { ok: true; version: string | null } | { ok: false; error: string };
