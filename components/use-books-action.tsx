"use client";

import { useCallback, useRef, useState, type FormEvent } from "react";
import { Loader2, LockKeyhole, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { unlockOwnerPin } from "@/actions/security-actions";
import { errorMessage } from "@/lib/utils";
import { useLanguage } from "@/components/language";
import type { ActionResult } from "@/lib/types";

/**
 * The PIN prompt a helper gets in the face of when they reach for the books.
 *
 * A locked action must not be a dead end: the owner types the PIN once here
 * and the refused action re-runs itself. Nobody has to remember what they were
 * doing, re-open a dialog, and press the button a second time.
 */

type RunOptions<T> = {
  /** Runs when the action succeeds — including on the retry after unlocking. */
  onDone?: (data: T) => void | Promise<void>;
  /** What was being attempted, shown in the prompt so it doesn't feel random. */
  what?: string;
};

/**
 * Runs a books-rewriting action, answering a LOCKED refusal with a PIN prompt
 * and an automatic retry. Handed to child dialogs as a prop so there is exactly
 * one prompt per screen — nesting a second dialog inside a dialog to ask for a
 * PIN is how you end up with two stacked modals and trapped focus.
 */
export type BooksAction = <T>(
  action: () => Promise<ActionResult<T>>,
  options?: RunOptions<T>,
) => Promise<ActionResult<T>>;

export function useBooksAction() {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [label, setLabel] = useState<string | null>(null);
  // The call to replay once the owner unlocks. Held in a ref because it is not
  // render state — nothing draws it, and re-creating it on every render would
  // drop a pending retry.
  const retry = useRef<null | (() => Promise<void>)>(null);

  const run: BooksAction = useCallback(async <T,>(
    action: () => Promise<ActionResult<T>>,
    options?: RunOptions<T>,
  ): Promise<ActionResult<T>> => {
    const attempt = async (): Promise<ActionResult<T>> => {
      try {
        const result = await action();
        if (result.ok) await options?.onDone?.(result.data);
        return result;
      } catch (error) {
        // The request itself failed (offline blip, server restarting) — turn it
        // into a refused result so the caller's busy state always unsets and
        // the failure surfaces, instead of a stuck button and a silent console.
        return { ok: false, error: errorMessage(error) } as ActionResult<T>;
      }
    };

    const result = await attempt();
    if (!result.ok && result.code === "LOCKED") {
      // Replay the *same* call with the same values the user already entered —
      // re-reading a form after the dialog closes would lose their input.
      retry.current = async () => {
        const retried = await attempt();
        if (!retried.ok) toast.error(retried.error);
      };
      setLabel(options?.what ?? null);
      setOpen(true);
    }
    return result;
  }, []);

  const cancel = useCallback(() => {
    setOpen(false);
    retry.current = null;
  }, []);

  /** Returns an error message to show, or null once the action has been replayed. */
  async function unlock(pin: string): Promise<string | null> {
    const replay = retry.current;
    if (!replay) return null;
    setBusy(true);
    try {
      const result = await unlockOwnerPin(pin);
      if (!result.ok) return result.error;
      setOpen(false);
      retry.current = null;
      toast.success(t("The books are open.", "हिसाब खुला छ।"));
      await replay();
      return null;
    } catch (error) {
      return errorMessage(error);
    } finally {
      setBusy(false);
    }
  }

  const prompt = (
    <PinPromptDialog open={open} busy={busy} action={label} onCancel={cancel} onSubmit={unlock} />
  );

  return { run, prompt };
}

function PinPromptDialog({
  open,
  busy,
  action,
  onCancel,
  onSubmit,
}: {
  open: boolean;
  busy: boolean;
  action: string | null;
  onCancel: () => void;
  onSubmit: (pin: string) => Promise<string | null>;
}) {
  const { t } = useLanguage();
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy || pin.length < 4) return;
    const failure = await onSubmit(pin.trim());
    if (failure) {
      setError(failure);
      setPin("");
      return;
    }
    setError(null);
    setPin("");
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) {
          setError(null);
          setPin("");
          onCancel();
        }
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <LockKeyhole size={18} /> {t("Owner PIN needed", "मालिकको पिन चाहिन्छ")}
          </DialogTitle>
          <DialogDescription>
            {action ? (
              <>
                <span className="font-medium text-foreground">{action}</span> {t("changes the books, so it waits for the owner's PIN. Enter it and this goes through on its own.", "ले हिसाब परिवर्तन गर्छ, त्यसैले मालिकको पिन पर्खन्छ। पिन हाल्नुहोस्, यो आफै अगाडि बढ्छ।")}
              </>
            ) : (
              t("This changes the books, so it waits for the owner's PIN. Enter it and this goes through on its own.", "यसले हिसाब परिवर्तन गर्छ, त्यसैले मालिकको पिन पर्खन्छ। पिन हाल्नुहोस्, यो आफै अगाडि बढ्छ।")
            )}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <Input
            value={pin}
            onChange={(e) => {
              setPin(e.target.value.replace(/[^0-9]/g, "").slice(0, 8));
              setError(null);
            }}
            type="password"
            inputMode="numeric"
            autoComplete="off"
            placeholder={t("Owner PIN", "मालिकको पिन")}
            aria-label={t("Owner PIN", "मालिकको पिन")}
            aria-invalid={error ? true : undefined}
            className="h-12 text-center text-lg font-bold tracking-[0.4em]"
            autoFocus
          />
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
              {t("Cancel", "रद्द गर्नुहोस्")}
            </Button>
            <Button type="submit" disabled={busy || pin.length < 4}>
              {busy ? <Loader2 className="animate-spin" /> : <ShieldCheck />}
              {t("Unlock & go", "खोलेर अगाडि बढ्नुहोस्")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
