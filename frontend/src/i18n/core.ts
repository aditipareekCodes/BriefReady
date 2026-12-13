/**
 * BriefReady i18n core.
 *
 * - English is the source + fallback language.
 * - Every namespace is declared with `defineMessages(en, { hi, mr })`. TypeScript enforces that the
 *   Hindi and Marathi dictionaries contain exactly the same keys as English (missing or extra keys
 *   fail `tsc -b`). `npm run i18n:check` re-verifies this at runtime and scans for hardcoded UI text.
 * - Only application-owned interface text belongs in dictionaries. Never route user-generated content
 *   (project names, client answers, evidence quotes, URLs, code, GitHub/Jira identifiers) through `t()`.
 */

export type Language = 'en' | 'hi' | 'mr';

export const LANGUAGES: readonly Language[] = ['en', 'hi', 'mr'] as const;
export const DEFAULT_LANGUAGE: Language = 'en';
export const LANGUAGE_STORAGE_KEY = 'briefready_language_v1';

/** Native display names (intentionally not translated so users can always find their language). */
export const LANGUAGE_NATIVE_NAMES: Record<Language, string> = {
  en: 'English',
  hi: 'हिन्दी',
  mr: 'मराठी',
};

/** BCP-47 tags used for Intl formatting, the Web Speech API and speech synthesis. */
export const LANGUAGE_LOCALES: Record<Language, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  mr: 'mr-IN',
};

export type MessageDict = Record<string, string>;

export interface NamespaceMessages<T extends MessageDict> {
  en: T;
  hi: { [K in keyof T]: string };
  mr: { [K in keyof T]: string };
}

/**
 * Declare one translation namespace. The `hi` / `mr` parameter types are derived from `en`, so the
 * compiler rejects missing keys and object-literal excess-property checks reject unknown keys.
 */
export function defineMessages<const T extends MessageDict>(
  en: T,
  translations: { hi: { [K in keyof T]: string }; mr: { [K in keyof T]: string } }
): NamespaceMessages<T> {
  return { en, hi: translations.hi, mr: translations.mr };
}

export function isLanguage(value: unknown): value is Language {
  return value === 'en' || value === 'hi' || value === 'mr';
}

export function readStoredLanguage(): Language | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return isLanguage(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function writeStoredLanguage(lang: Language): void {
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // Storage may be unavailable (private mode); the in-memory choice still applies.
  }
}

export type InterpolationValues = Record<string, string | number | null | undefined>;

/** Replace `{name}` placeholders. Unknown placeholders are left visible so mistakes are noticed. */
export function interpolate(template: string, values?: InterpolationValues): string {
  if (!values) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const v = values[key];
    return v === undefined || v === null ? match : String(v);
  });
}

// Module-level mirror of the active language so non-React code (e.g. the API client translating
// backend error codes) can read it without a hook.
let activeLanguage: Language = readStoredLanguage() ?? DEFAULT_LANGUAGE;

export function getActiveLanguage(): Language {
  return activeLanguage;
}

export function setActiveLanguage(lang: Language): void {
  activeLanguage = lang;
}
