import { WifiOff } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { APP_NAME } from "@/lib/constants";

export const metadata = { title: "Offline — Milan Grocery" };

/**
 * The service worker's fallback: shown when the shop PC is unreachable.
 * The browser's own dead error page used to be the only thing a helper saw
 * when the server rebooted mid-day — this speaks the app's voice instead.
 */
export default function OfflinePage() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
          <WifiOff size={26} />
        </span>
        <h1 className="mt-4 font-heading text-xl font-bold text-foreground">Can't reach the shop computer</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          The counter isn't answering right now — it may be rebooting or the WiFi dropped. Nothing typed here is
          saved anywhere, so please wait it out. Any bill you finished before this is already safe in the books.
        </p>
        <Button render={<Link href="/" />} className="mt-5 w-44">
          Try again
        </Button>
        <p className="mt-4 text-xs text-muted-foreground">
          Still stuck? On the shop computer check that the app is running, then reopen this page.
        </p>
      </div>
    </div>
  );
}
