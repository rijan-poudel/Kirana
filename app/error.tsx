"use client";

import { useEffect } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { useLanguage } from "@/components/language";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useLanguage();
  useEffect(() => {
    // Surfaced in the dev overlay / server logs; nothing shown to the shopkeeper.
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-20 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
        <AlertTriangle size={26} />
      </span>
      <h1 className="mt-4 font-heading text-xl font-bold text-foreground">{t("This screen couldn’t load", "यो स्क्रिन खोल्न सकिएन")}</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {t(
          "Try loading the screen again. If you were saving a change, check the record before submitting it again.",
          "स्क्रिन फेरि खोल्नुहोस्। परिवर्तन सेभ गर्दै हुनुहुन्थ्यो भने फेरि पठाउनुअघि रेकर्ड जाँच गर्नुहोस्।"
        )}
      </p>
      <div className="mt-5 flex gap-2">
        <Button onClick={reset}>
          <RefreshCw /> {t("Try again", "फेरि प्रयास गर्नुहोस्")}
        </Button>
        <Button variant="outline" nativeButton={false} render={<Link href="/" />}>
          {t("Go to Counter", "काउन्टरमा जानुहोस्")}
        </Button>
      </div>
      {error.digest && <p className="mt-4 font-mono text-xs text-muted-foreground/60">ref: {error.digest}</p>}
    </div>
  );
}
