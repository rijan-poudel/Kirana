import { WifiOff, RefreshCw } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Offline — Milan Kirana POS" };

/**
 * The service worker's fallback: shown when the shop PC is unreachable.
 * The browser's own dead error page used to be the only thing a helper saw
 * when the server rebooted mid-day — this speaks the app's voice instead.
 */
export default function OfflinePage() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-md rounded-3xl border border-border bg-surface p-8 text-center shadow-md">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-warning/20 text-warning-foreground">
          <WifiOff size={28} />
        </span>
        <h1 className="mt-5 text-xl font-bold text-ink">
          दुकानको कम्प्युटर जोडिएन / Can't Reach Shop PC
        </h1>
        <p className="mt-3 text-sm text-ink-muted leading-relaxed">
          काउन्टर कम्प्युटर अहिले सम्पर्कमा छैन — रिबुट हुँदै वा वाइफाइ छुटेको हुन सक्छ।
          पहिले बनेका सबै बिलहरू सुरक्षित छन्।
        </p>
        <p className="mt-1 text-xs text-ink-muted">
          The counter computer isn't answering. Any completed bills are safely saved.
        </p>
        <div className="mt-6 flex justify-center">
          <Button render={<Link href="/" />} className="pill-primary">
            <RefreshCw size={15} />
            पुनः प्रयास गर्नुहोस् / Try Again
          </Button>
        </div>
        <p className="mt-5 text-xs text-ink-muted/80">
          पसलको मुख्य कम्प्युटरमा एप चलिरहेको छ कि छैन जाँच्नुहोस्।
        </p>
      </div>
    </div>
  );
}
