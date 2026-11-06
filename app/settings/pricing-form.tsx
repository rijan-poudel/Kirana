"use client";

import { useActionState, type ReactNode } from "react";
import { savePricingSetting } from "@/actions/pricing-actions";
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
  return (
    <form action={submit} className="space-y-3">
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
