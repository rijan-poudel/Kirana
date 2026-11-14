"use client";

import { useEffect } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import Link from "next/link";
import { useLanguage } from "@/components/language";
import { PageRecovery } from "@/components/page-recovery";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useLanguage();
  useEffect(() => {
    // Surfaced in the dev overlay / server logs; nothing shown to the shopkeeper.
    console.error(error);
  }, [error]);

  return (
    <PageRecovery
      icon={<AlertTriangle size={26} />}
      title={t("This screen couldn’t load", "यो स्क्रिन खोल्न सकिएन")}
      description={t(
        "Try loading the screen again. If you were saving a change, check the record before submitting it again.",
        "स्क्रिन फेरि खोल्नुहोस्। परिवर्तन सेभ गर्दै हुनुहुन्थ्यो भने फेरि पठाउनुअघि रेकर्ड जाँच गर्नुहोस्।",
      )}
    >
      <Button onClick={reset}>
        <RefreshCw /> {t("Try again", "फेरि प्रयास गर्नुहोस्")}
      </Button>
      <Link href="/" className={buttonVariants({ variant: "outline" })}>
        {t("Go to Counter", "काउन्टरमा जानुहोस्")}
      </Link>
    </PageRecovery>
  );
}
