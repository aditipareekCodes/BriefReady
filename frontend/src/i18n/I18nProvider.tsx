import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_LOCALES,
  LANGUAGE_NATIVE_NAMES,
  interpolate,
  readStoredLanguage,
  setActiveLanguage,
  writeStoredLanguage,
  type InterpolationValues,
  type Language,
} from './core';
import { I18nContext, translate, translateStrict, type I18nContextValue } from './context';

function applyDocumentLanguage(lang: Language): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = lang;
  document.documentElement.dataset.script = lang === 'en' ? 'latin' : 'devanagari';
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>(() => readStoredLanguage() ?? DEFAULT_LANGUAGE);
  const [hasExplicitChoice, setHasExplicitChoice] = useState<boolean>(() => readStoredLanguage() !== null);

  // Keep <html lang>, the module-level mirror and storage in sync with React state.
  useEffect(() => {
    setActiveLanguage(language);
    applyDocumentLanguage(language);
  }, [language]);

  // Sync the choice across open tabs.
  useEffect(() => {
    const onStorage = () => {
      const stored = readStoredLanguage();
      if (stored) {
        setLanguageState(stored);
        setHasExplicitChoice(true);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const setLanguage = useCallback((lang: Language) => {
    setActiveLanguage(lang);
    writeStoredLanguage(lang);
    setHasExplicitChoice(true);
    setLanguageState(lang);
  }, []);

  /** Apply a suggested default (e.g. an invitation's preferred language) only if the user never chose one. */
  const suggestLanguage = useCallback(
    (lang: Language) => {
      if (!hasExplicitChoice) {
        setActiveLanguage(lang);
        setLanguageState(lang);
      }
    },
    [hasExplicitChoice]
  );

  const value = useMemo<I18nContextValue>(() => {
    const locale = LANGUAGE_LOCALES[language];
    // Force Latin (0-9) digits in Intl output so numbers match the dictionaries and stay unambiguous.
    const intlLocale = `${locale}-u-nu-latn`;
    return {
      language,
      locale,
      languageName: LANGUAGE_NATIVE_NAMES[language],
      setLanguage,
      suggestLanguage,
      t: (key, values) => translate(language, key, values),
      tx: (key: string, fallback?: string, values?: InterpolationValues) => {
        const out = translateStrict(language, key, values);
        return out ?? (fallback !== undefined ? interpolate(fallback, values) : key);
      },
      formatNumber: (n: number, options?: Intl.NumberFormatOptions) => {
        try {
          return new Intl.NumberFormat(intlLocale, options).format(n);
        } catch {
          return String(n);
        }
      },
      formatDate: (input: string | number | Date, options?: Intl.DateTimeFormatOptions) => {
        const d = input instanceof Date ? input : new Date(input);
        if (Number.isNaN(d.getTime())) return String(input);
        try {
          return new Intl.DateTimeFormat(intlLocale, options ?? { dateStyle: 'medium' }).format(d);
        } catch {
          return d.toLocaleDateString();
        }
      },
    };
  }, [language, setLanguage, suggestLanguage]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}
