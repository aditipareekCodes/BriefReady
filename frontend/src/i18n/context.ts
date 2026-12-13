import { createContext, useContext } from 'react';
import {
  DEFAULT_LANGUAGE,
  getActiveLanguage,
  interpolate,
  LANGUAGE_LOCALES,
  LANGUAGE_NATIVE_NAMES,
  type InterpolationValues,
  type Language,
} from './core';
import { messages, type Namespace, type TranslationKey } from './messages';

export interface I18nContextValue {
  language: Language;
  /** BCP-47 locale for Intl / speech APIs (en-IN, hi-IN, mr-IN). */
  locale: string;
  languageName: string;
  setLanguage: (lang: Language) => void;
  suggestLanguage: (lang: Language) => void;
  /** Type-checked translation lookup. */
  t: (key: TranslationKey, values?: InterpolationValues) => string;
  /** Lookup for keys built at runtime (e.g. from backend enums). Falls back to `fallback`, then the key. */
  tx: (key: string, fallback?: string, values?: InterpolationValues) => string;
  formatNumber: (n: number, options?: Intl.NumberFormatOptions) => string;
  formatDate: (input: string | number | Date, options?: Intl.DateTimeFormatOptions) => string;
}

type AnyDict = Record<string, string>;

function lookup(lang: Language, ns: string, key: string): string | undefined {
  const bundle = (messages as unknown as Record<string, Record<Language, AnyDict>>)[ns];
  if (!bundle) return undefined;
  const localized = bundle[lang]?.[key];
  if (typeof localized === 'string' && localized.length > 0) return localized;
  const fallback = bundle.en?.[key];
  return typeof fallback === 'string' ? fallback : undefined;
}

/** Returns the translation, or undefined when the key does not exist in any language. */
export function translateStrict(
  lang: Language,
  fullKey: string,
  values?: InterpolationValues
): string | undefined {
  const dot = fullKey.indexOf('.');
  const ns = dot > 0 ? fullKey.slice(0, dot) : '';
  const key = dot > 0 ? fullKey.slice(dot + 1) : fullKey;
  const found = ns ? lookup(lang, ns, key) : undefined;
  return found === undefined ? undefined : interpolate(found, values);
}

/** Returns the translation; a missing key renders as the key itself (and warns in development). */
export function translate(lang: Language, fullKey: string, values?: InterpolationValues): string {
  const found = translateStrict(lang, fullKey, values);
  if (found === undefined) {
    if (import.meta.env.DEV) {
      console.warn(`[i18n] Missing translation key: ${fullKey}`);
    }
    return fullKey;
  }
  return found;
}

/** Translate outside React (uses the active language mirror). */
export function translateNow(key: TranslationKey, values?: InterpolationValues): string {
  return translate(getActiveLanguage(), key, values);
}

/** Translate a backend error code if a specific translation exists. */
export function translateErrorCode(code: string | undefined | null): string | undefined {
  if (!code) return undefined;
  return translateStrict(getActiveLanguage(), `errors.${code}`);
}

export function hasNamespace(ns: string): ns is Namespace {
  return ns in messages;
}

const fallbackContext: I18nContextValue = {
  language: DEFAULT_LANGUAGE,
  locale: LANGUAGE_LOCALES[DEFAULT_LANGUAGE],
  languageName: LANGUAGE_NATIVE_NAMES[DEFAULT_LANGUAGE],
  setLanguage: () => undefined,
  suggestLanguage: () => undefined,
  t: (key, values) => translate(DEFAULT_LANGUAGE, key, values),
  tx: (key, fallback, values) =>
    translateStrict(DEFAULT_LANGUAGE, key, values) ?? (fallback !== undefined ? interpolate(fallback, values) : key),
  formatNumber: (n) => String(n),
  formatDate: (input) => String(input),
};

export const I18nContext = createContext<I18nContextValue>(fallbackContext);

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
