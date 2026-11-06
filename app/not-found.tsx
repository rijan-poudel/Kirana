import { Compass, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getLang, tFor } from "@/lib/server-lang";

/** A lost URL shows the shop's own 404 — same shell, same voice, a way back. */
export default async function NotFound() {
  const t = tFor(await getLang());
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-20 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
        <Compass size={26} />
      </span>
      <h1 className="mt-4 font-heading text-xl font-bold text-foreground">{t("Page not found", "पृष्ठ फेला परेन")}</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {t("Check the address or return to the counter.", "ठेगाना जाँच गर्नुहोस् वा काउन्टरमा फर्कनुहोस्।")}
      </p>
      <Button className="mt-5" nativeButton={false} render={<a href="/" />}>
        <Store /> {t("Go to Counter", "काउन्टरमा जानुहोस्")}
      </Button>
    </div>
  );
}
