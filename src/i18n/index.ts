import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import { locale } from "@tauri-apps/plugin-os";
import { isTauri } from "../lib/api";
import en from "./locales/en.json";
import de from "./locales/de.json";

export type AppLanguage = "system" | "de" | "en";
type ResolvedLanguage = "de" | "en";

/** Resolves "system" to the Windows UI language via `@tauri-apps/plugin-os`
 *  (falling back to the browser's `navigator.language` outside Tauri, e.g.
 *  this app's own dev server) - anything that isn't German falls back to
 *  English rather than failing to load. */
async function detectSystemLanguage(): Promise<ResolvedLanguage> {
  if (isTauri()) {
    try {
      const detected = await locale();
      if (detected?.toLowerCase().startsWith("de")) return "de";
      return "en";
    } catch {
      // Fall through to the navigator-based guess below.
    }
  }
  if (typeof navigator !== "undefined" && navigator.language.toLowerCase().startsWith("de")) return "de";
  return "en";
}

async function resolve(language: AppLanguage): Promise<ResolvedLanguage> {
  return language === "system" ? detectSystemLanguage() : language;
}

let initialized = false;

/** Must resolve before the app's first render, so no component ever sees
 *  i18next uninitialized (which would flash raw translation keys instead
 *  of text). Called once from `main.tsx`. */
export async function initI18n(language: AppLanguage): Promise<void> {
  const lng = await resolve(language);
  await i18next.use(initReactI18next).init({
    resources: { en: { translation: en }, de: { translation: de } },
    lng,
    fallbackLng: "en",
    interpolation: { escapeValue: false },
  });
  initialized = true;
}

/** Called whenever the user changes Settings -> Appearance -> Language. */
export function setI18nLanguage(language: AppLanguage): void {
  if (!initialized) return;
  void resolve(language).then((lng) => i18next.changeLanguage(lng));
}

export { i18next };
