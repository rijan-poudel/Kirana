import type { Metadata, Viewport } from "next";
import { Nunito, Nunito_Sans } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";
import Sidebar from "@/components/sidebar";
import { CommandMenu } from "@/components/command-menu";
import { PageProgress } from "@/components/page-progress";
import { LanguageProvider } from "@/components/language";
import PwaRegister from "@/components/pwa";
import ShortcutHelp from "@/components/shortcut-help";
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
  manifest: "/manifest.webmanifest",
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
          <div className="relative min-h-screen md:flex bg-slate-100/60">
            <Sidebar />
            <main className="min-w-0 flex-1">
              {children}
            </main>
          </div>
          <CommandMenu />
          <PwaRegister />
          <ShortcutHelp />
          <Toaster richColors position="top-center" />
        </LanguageProvider>
      </body>
    </html>
  );
}
