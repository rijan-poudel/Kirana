import Link from "next/link";
import prisma from "@/lib/prisma";
import { currentBillingOperator } from "@/lib/billing-operator";
import { getShopSetup } from "@/lib/shop-profile-server";
import { ShopProfileProvider } from "@/components/shop-profile";
import { ShopSetupGate } from "@/components/shop-setup-gate";
import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Suspense } from "react";
import "./globals.css";
import { AppShell } from "@/components/app-shell";
import { CommandMenu } from "@/components/command-menu";
import { PageProgress } from "@/components/page-progress";
import { LanguageProvider } from "@/components/language";
import PwaRegister from "@/components/pwa";
import ShortcutHelp from "@/components/shortcut-help";
import { getLang } from "@/lib/server-lang";

// Shop identity and setup state belong to the running installation, not the
// build machine. This also keeps error/offline pages from querying an
// uninitialized database while Next prerenders a fresh checkout in CI.
export const dynamic = "force-dynamic";

const jakarta = localFont({ src: "./fonts/plus-jakarta-sans-latin-wght-normal.woff2", variable: "--font-plus-jakarta", weight: "200 800", adjustFontFallback: false });
const devanagari = localFont({ src: "./fonts/noto-sans-devanagari-devanagari-wght-normal.woff2", variable: "--font-noto-devanagari", weight: "100 900", adjustFontFallback: false });

export async function generateMetadata(): Promise<Metadata> {
  const { profile } = await getShopSetup();
  const name = profile.name || "Kirana";
  return {
    title: { default: name, template: `%s — ${name}` },
    description: `Offline billing, khata, inventory and delivery management for ${name}.`,
    manifest: "/manifest.webmanifest",
    other: { "color-scheme": "light" },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#FAF9F5",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [{ profile, required }, lang, operatorCount, operator] = await Promise.all([getShopSetup(), getLang(), prisma.billingOperator.count(), currentBillingOperator(prisma)]);
  return (
    <html lang={lang} className={`${jakarta.variable} ${devanagari.variable}`} suppressHydrationWarning>
      <body className="antialiased min-h-screen bg-canvas text-ink">
          <LanguageProvider initialLang={lang}>
            <Suspense fallback={null}>
              <PageProgress />
            </Suspense>
            <ShopProfileProvider value={profile}>
              <ShopSetupGate required={required} profile={profile}>
                <AppShell>
                  {operatorCount > 0 && <Link href="/operator" className="mb-2 inline-flex rounded-control border px-3 py-1 text-sm">
                    {lang === "ne" ? "काउन्टर कर्मचारी" : "Counter operator"} · {operator || (lang === "ne" ? "लगइन" : "Sign in")}
                  </Link>}
                  {children}
                </AppShell>
                <CommandMenu />
                <PwaRegister />
                <ShortcutHelp />
              </ShopSetupGate>
            </ShopProfileProvider>
          </LanguageProvider>
      </body>
    </html>
  );
}
