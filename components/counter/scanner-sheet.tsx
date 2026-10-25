"use client";

import ScanDialog from "@/app/scan-dialog";

export function ScannerSheet({
  open,
  onOpenChange,
  onDetected,
  active,
  onActiveChange,
  labelForCode,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDetected: (code: string) => void;
  active: boolean;
  onActiveChange: (active: boolean) => void;
  labelForCode?: (code: string) => string | null;
}) {
  return (
    <ScanDialog
      open={open}
      onOpenChange={onOpenChange}
      onDetected={onDetected}
      inline={true}
      active={active}
      onActiveChange={onActiveChange}
      onDeactivate={() => {
        onOpenChange(false);
        onActiveChange(false);
      }}
      labelForCode={labelForCode}
    />
  );
}
