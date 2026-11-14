"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Banknote } from "lucide-react";
import { Button } from "@/components/ui/button";
import dynamic from "next/dynamic";
import { useLanguage } from "@/components/language";

const ShiftDialog = dynamic(() => import("@/components/shifts/shift-dialog").then((module) => module.ShiftDialog));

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
