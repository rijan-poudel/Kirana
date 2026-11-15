import { getShopSetup } from "@/lib/shop-profile-server";
import { ShopProfileProvider } from "@/components/shop-profile";
import { ShopSetupGate } from "@/components/shop-setup-gate";
import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import "./globals.css";
import { AppShell } from "@/components/app-shell";
import { ThemeProvider } from "@/components/theme-provider";
import { CommandMenu } from "@/components/command-menu";
import { PageProgress } from "@/components/page-progress";
import { LanguageProvider } from "@/components/language";
import PwaRegister from "@/components/pwa";
import ShortcutHelp from "@/components/shortcut-help";

export async function generateMetadata(): Promise<Metadata> {
  const { profile } = await getShopSetup();
  const name = profile.name || "Kirana";
  return {
    title: { default: name, template: `%s — ${name}` },
    description: `Offline billing, khata, inventory and delivery management for ${name}.`,
    manifest: "/manifest.webmanifest",
    other: { "color-scheme": "light dark" },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#1E4D43" },
    { media: "(prefers-color-scheme: dark)", color: "#111816" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { profile, required } = await getShopSetup();
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased min-h-screen bg-canvas text-ink">
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem>
          <LanguageProvider>
            <Suspense fallback={null}>
              <PageProgress />
            </Suspense>
            <ShopProfileProvider value={profile}>
              <ShopSetupGate required={required} profile={profile}>
                <AppShell>{children}</AppShell>
                <CommandMenu />
                <PwaRegister />
                <ShortcutHelp />
              </ShopSetupGate>
            </ShopProfileProvider>
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
