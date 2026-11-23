import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Load the everyday workspaces first. Owner-only pages check the PIN on
// entry, and Reports and Settings can also trigger a backup.
const counterWarmRoutes = [
  "/inventory",
  "/khata",
  "/bills",
  "/suppliers",
  "/delivery",
  "/inventory/history",
  "/count",
  "/reorder",
  "/reorder/orders",
];

export function canWarmShopRoute(href: string) {
  return href === "/" || counterWarmRoutes.includes(href);
}

export function useCounterRouteWarmup(ready: boolean) {
  const router = useRouter();

  useEffect(() => {
    if (!ready || process.env.NODE_ENV !== "production") return;

    let nextRoute = 0;
    let timer: number | undefined;
    let idle: number | undefined;

    function schedule(delay: number) {
      if (nextRoute >= counterWarmRoutes.length || document.hidden || !navigator.onLine) return;
      timer = window.setTimeout(() => {
        if (window.requestIdleCallback) idle = window.requestIdleCallback(warmNext, { timeout: 1200 });
        else warmNext();
      }, delay);
    }

    function warmNext() {
      if (document.hidden || !navigator.onLine) return;
      router.prefetch(counterWarmRoutes[nextRoute++]);
      schedule(350);
    }

    function cancel() {
      window.clearTimeout(timer);
      if (idle !== undefined) window.cancelIdleCallback(idle);
    }

    function resume() {
      cancel();
      schedule(150);
    }

    // Give cart restoration and the first interactive paint priority.
    schedule(150);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    return () => {
      cancel();
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
    };
  }, [ready, router]);
}
