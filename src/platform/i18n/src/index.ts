import { rune } from "@tutors/runes";
import en, { type MessageKey } from "./messages/en.ts";
import fr from "./messages/fr.ts";
import de from "./messages/de.ts";
import it from "./messages/it.ts";
import es from "./messages/es.ts";
import ga from "./messages/ga.ts";
import hi from "./messages/hi.ts";

export const SUPPORTED_LOCALES = ["en", "fr", "de", "it", "es", "ga", "hi"] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];
export type { MessageKey };

const messages: Record<SupportedLocale, Record<string, string>> = { en, fr, de, it, es, ga, hi };

export const locale = rune<SupportedLocale>("en");

/** The message in the selected language, with each `{name}` in it replaced by that entry of `values`. */
export function t(key: MessageKey, values: Record<string, string | number> = {}): string {
  const message = messages[locale.value]?.[key] ?? messages.en[key] ?? key;
  return message.replace(/\{(\w+)\}/g, (placeholder, name: string) => (Object.hasOwn(values, name) ? String(values[name]) : placeholder));
}

export function setLocale(newLocale: SupportedLocale) {
  locale.value = newLocale;
  if (typeof document !== "undefined") {
    document.cookie = `locale=${newLocale};path=/;max-age=31536000;SameSite=Lax`;
    document.documentElement.lang = newLocale;
  }
}

export function initLocaleFromCookie(cookieHeader?: string): SupportedLocale {
  if (!cookieHeader) return "en";
  const match = cookieHeader.match(/(?:^|;\s*)locale=([a-z]{2})/);
  if (match && SUPPORTED_LOCALES.includes(match[1] as SupportedLocale)) {
    return match[1] as SupportedLocale;
  }
  return "en";
}
