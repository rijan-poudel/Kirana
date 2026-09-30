import { Compass, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { APP_NAME } from "@/lib/constants";

/** A lost URL shows the shop's own 404 — same shell, same voice, a way back. */
export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-20 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
        <Compass size={26} />
      </span>
      <h1 className="mt-4 font-heading text-xl font-bold text-foreground">That page doesn&apos;t exist</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        The address may have been typed wrong — {APP_NAME} has nine screens, all reachable from the menu on the left.
      </p>
      <Button className="mt-5" nativeButton={false} render={<a href="/" />}>
        <Store /> Go to Counter
      </Button>
    </div>
  );
}
