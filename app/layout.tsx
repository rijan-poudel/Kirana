import type { Metadata, Viewport } from "next";
import { Nunito, Nunito_Sans } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";
import Sidebar from "@/components/sidebar";
import { CommandMenu } from "@/components/command-menu";
import { PageProgress } from "@/components/page-progress";
import { LanguageProvider } from "@/components/language";
import { Toaster } from "@/components/ui/sonner";
import { APP_LOCATION, APP_NAME } from "@/lib/constants";

const nunito = Nunito({
  subsets: ["latin"],
  weight: ["700", "800", "900"],
  variable: "--font-nunito",
  display: "swap",
});

const nunitoSans = Nunito_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-nunito-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: `${APP_NAME} — Gaindakot`,
    template: `%s — ${APP_NAME}`,
  },
  description: `Offline billing, khata, inventory and delivery management for ${APP_NAME}, ${APP_LOCATION}.`,
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#16a34a",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${nunito.variable} ${nunitoSans.variable}`}>
      <body className="antialiased">
        <LanguageProvider>
          <Suspense fallback={null}>
            <PageProgress />
          </Suspense>
          {/* The rail reads as a frame: from md up the page itself is an inset,
              rounded panel floating on the tinted canvas. No overflow-hidden
              here — the counter's sticky bill panel needs the viewport scroll. */}
          <div className="min-h-screen md:flex md:bg-canvas">
            <Sidebar />
            <main className="min-w-0 flex-1 md:my-3 md:mr-3 md:rounded-2xl md:bg-background md:ring-1 md:ring-sidebar-border md:shadow-lg md:shadow-black/10">
              {children}
            </main>
          </div>
          <CommandMenu />
          <Toaster richColors position="top-center" />
        </LanguageProvider>
      </body>
    </html>
  );
}
