import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, Noto_Sans_Devanagari } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";
import { AppShell } from "@/components/app-shell";
import { ThemeProvider } from "@/components/theme-provider";
import { CommandMenu } from "@/components/command-menu";
import { PageProgress } from "@/components/page-progress";
import { LanguageProvider } from "@/components/language";
import PwaRegister from "@/components/pwa";
import ShortcutHelp from "@/components/shortcut-help";
import { Toaster } from "@/components/ui/sonner";
import { APP_LOCATION, APP_NAME } from "@/lib/constants";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const notoSansDevanagari = Noto_Sans_Devanagari({
  subsets: ["devanagari"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-noto-devanagari",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: `${APP_NAME} — Gaindakot`,
    template: `%s — ${APP_NAME}`,
  },
  description: `Offline billing, khata, inventory and delivery management for ${APP_NAME}, ${APP_LOCATION}.`,
  manifest: "/manifest.webmanifest",
  other: {
    "color-scheme": "light dark",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#1E4D43" },
    { media: "(prefers-color-scheme: dark)", color: "#111816" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${plusJakarta.variable} ${notoSansDevanagari.variable}`}
    >
      <body className="antialiased min-h-screen bg-canvas text-ink">
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem>
          <LanguageProvider>
            <Suspense fallback={null}>
              <PageProgress />
            </Suspense>
            <AppShell>
              {children}
            </AppShell>
            <CommandMenu />
            <PwaRegister />
            <ShortcutHelp />
            <Toaster richColors position="top-center" />
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
