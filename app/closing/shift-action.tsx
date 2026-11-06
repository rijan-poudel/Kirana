"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Banknote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ShiftDialog } from "@/components/shifts/shift-dialog";
import { useLanguage } from "@/components/language";

export function ShiftAction({ hasOpenShift }: { hasOpenShift: boolean }) {
  const { t } = useLanguage();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Banknote />
        {hasOpenShift ? t("Enter counted cash", "गनिएको नगद लेख्नुहोस्") : t("Start a shift", "सिफ्ट सुरु गर्नुहोस्")}
      </Button>
      {open && <ShiftDialog isOpen onClose={() => setOpen(false)} onShiftChanged={() => router.refresh()} />}
    </>
  );
}
