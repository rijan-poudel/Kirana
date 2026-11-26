"use client";

import { useEffect, useRef, useActionState, type ReactNode } from "react";
import { savePricingSetting } from "@/actions/pricing-actions";
import { useEntryDraft } from "@/hooks/use-entry-draft";
import { Button } from "@/components/ui/button";

export function PricingForm({
  action, children, id, submitLabel = "Save",
}: {
  action: string;
  children?: ReactNode;
  id?: string;
  submitLabel?: string;
}) {
  const [result, submit, pending] = useActionState(savePricingSetting, {});
  const formRef = useRef<HTMLFormElement>(null);
  const draft = useEntryDraft(`pricing-settings:${action}:${id ?? "new"}`, {} as Record<string, string>);

  useEffect(() => {
    if (result.saved) draft.clear({});
    // `draft` is rebuilt each render; depending on it would re-clear the form on
    // every render for as long as result.saved stays true.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  function restore() {
    const form = formRef.current;
    if (!form || !draft.saved) return;
    for (const [name, value] of Object.entries(draft.saved)) {
      const control = form.elements.namedItem(name);
      if (control instanceof HTMLInputElement || control instanceof HTMLSelectElement) control.value = value;
    }
    draft.resume();
  }

  return (
    <form ref={formRef} action={submit} className="space-y-3" onChange={(event) => {
      const values: Record<string, string> = {};
      for (const [name, value] of new FormData(event.currentTarget)) {
        if (name !== "action" && name !== "id" && typeof value === "string") values[name] = value;
      }
      draft.update(values);
    }}>
      {draft.saved && Object.keys(draft.saved).length > 0 && <Button type="button" variant="outline" size="sm" onClick={restore}>Continue draft</Button>}
      <input type="hidden" name="action" value={action} />
      {id && <input type="hidden" name="id" value={id} />}
      <div className="flex flex-wrap items-end gap-3">
        {children}
        <Button type="submit" size="sm" variant={action.startsWith("remove") ? "outline" : "default"} disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
      </div>
      {result.error && <p role="alert" className="text-sm text-danger">{result.error}</p>}
      {result.saved && <p role="status" className="text-sm text-status-success-text">Saved.</p>}
    </form>
  );
}
