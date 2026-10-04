import { cookies } from "next/headers";

/**
 * Server-side language for server components (Reports overview, headers).
 * The EN/ने toggle writes the `milan-lang` cookie; `cookies()` here reads it
 * back at render time, so server-rendered strings follow the toggle after its
 * router.refresh(). Calling getLang() opts a route into dynamic rendering —
 * only use it on pages that are already dynamic (everything data-driven is).
 *
 * Kept free of client imports so it can be pulled into any server component.
 */

export type ServerLang = "en" | "ne";

const COOKIE_KEY = "milan-lang";

export async function getLang(): Promise<ServerLang> {
  const jar = await cookies();
  return jar.get(COOKIE_KEY)?.value === "ne" ? "ne" : "en";
}

/** A plain t(en, ne) bound to the cookie's language — for server JSX. */
export function tFor(lang: ServerLang): (en: string, ne: string) => string {
  return (en, ne) => (lang === "ne" ? ne : en);
}
