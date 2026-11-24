"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";

/* ── Language ──────────────────────────────────────────────────────────────
   One language on screen at a time — English by default, Nepali on toggle.
   Bilingual labels stop being clutter; `t(en, ne)` picks the string.

   The choice lives in TWO places: localStorage (instant, this browser) and a
   `milan-lang` cookie (readable by server components via lib/server-lang.ts,
   so server-rendered screens follow the toggle too). Switching the language
   triggers a router.refresh() so the server strings flip in the same tap. */
export type Lang = "en" | "ne";

const STORAGE_KEY = "milan-lang";
const COOKIE_KEY = "milan-lang";

function writeLangCookie(lang: Lang) {
  document.cookie = `${COOKIE_KEY}=${lang};path=/;max-age=31536000;samesite=lax`;
}

function readLangCookie(): Lang | null {
  const match = document.cookie.split(/;\s*/).find((c) => c.startsWith(`${COOKIE_KEY}=`));
  const value = match?.split("=")[1];
  return value === "ne" || value === "en" ? value : null;
}

const LanguageContext = createContext<{
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (en: string, ne: string) => string;
}>({
  lang: "en",
  setLang: () => {},
  t: (en) => en,
});

export function LanguageProvider({ children, initialLang = "en" }: { children: ReactNode; initialLang?: Lang }) {
  const router = useRouter();
  const [lang, setLangState] = useState<Lang>(initialLang);

  useEffect(() => {
    // The cookie is the source of truth (it reaches the server); localStorage
    // is the legacy home and still works — a browser with an old choice but
    // no cookie gets synced once so the server-rendered screens follow.
    const cookie = readLangCookie();
    let saved: Lang | null = cookie;
    if (!saved) {
      try {
        const local = window.localStorage.getItem(STORAGE_KEY);
        saved = local === "ne" || local === "en" ? local : null;
      } catch {
        // No storage — English stays.
      }
      if (saved) {
        setLangState(saved);
        writeLangCookie(saved);
        // Server strings were rendered in English — bring them over.
        router.refresh();
      }
    } else if (saved !== "en") {
      setLangState(saved);
    }
  }, [router]);

  // Screen readers pronounce from this — keep it in step with the toggle.
  useEffect(() => {
    document.documentElement.lang = lang === "ne" ? "ne" : "en";
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage unavailable — toggle works for this session only.
    }
    writeLangCookie(next);
    // Server-rendered screens (Reports overview, headers) read the cookie —
    // refresh re-renders them in the new language in the same tap.
    router.refresh();
  }, [router]);

  const t = useCallback((en: string, ne: string) => (lang === "ne" ? ne : en), [lang]);

  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}
