import Link from "next/link";
import { Compass, Store } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { getLang, tFor } from "@/lib/server-lang";
import { PageRecovery } from "@/components/page-recovery";

/** A lost URL shows the shop's own 404 — same shell, same voice, a way back. */
export default async function NotFound() {
  const t = tFor(await getLang());
  return (
    <PageRecovery
      icon={<Compass size={26} />}
      title={t("Page not found", "पृष्ठ फेला परेन")}
      description={t(
        "Check the address or return to the counter.",
        "ठेगाना जाँच गर्नुहोस् वा काउन्टरमा फर्कनुहोस्।",
      )}
    >
      <Link href="/" className={buttonVariants()}>
        <Store /> {t("Go to Counter", "काउन्टरमा जानुहोस्")}
      </Link>
    </PageRecovery>
  );
}
