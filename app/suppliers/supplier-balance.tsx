"use client";

import { Badge } from "@/components/ui/badge";
import { Amount } from "@/components/ui/amount";
import { useLanguage } from "@/components/language";

/** A balance badge that reads the way the owner thinks: what we still owe to the vendor. */
export function BalanceBadge({ balance }: { balance: number }) {
  const { t } = useLanguage();
  if (balance > 0.01) return <Badge variant="warning">{t("Payable", "तिर्न बाँकी")} <Amount value={balance} size="xs" color="warning" className="ml-1" /></Badge>;
  if (balance < -0.01) return <Badge variant="info">{t("Advance", "अग्रिम")} <Amount value={-balance} size="xs" color="default" className="ml-1" /></Badge>;
  return <Badge variant="success">{t("Settled", "चुक्ता")}</Badge>;
}

