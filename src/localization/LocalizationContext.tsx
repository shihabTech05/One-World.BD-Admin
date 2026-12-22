import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import {
  normalizeLocale,
  SUPPORTED_LOCALES,
  type AppLocale,
} from '../design-system/tokens/ow09Tokens';
import i18n, { LOCALE_STORAGE_KEY, readPersistedLocale } from './i18n';
import type { TranslationKey } from './translations';
import {
  formatBdtAmount,
  formatCount,
  formatDateTime12h,
  formatShortDate,
} from '../utilities/formatters';

export interface LocalizationContextValue {
  locale: AppLocale;
  setLocale: (locale: AppLocale | string) => void;
  toggleLocale: () => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  formatBdt: (amount: number) => string;
  formatNumber: (value: number) => string;
  formatDateTime: (iso: string, tz?: 'Asia/Dhaka' | 'Europe/Belgrade') => string;
  formatDate: (iso: string, tz?: 'Asia/Dhaka' | 'Europe/Belgrade') => string;
}

const LocalizationContext = createContext<LocalizationContextValue | null>(null);

const LocalizationBridge: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t: i18nT, i18n: activeI18n } = useTranslation();
  const [locale, setLocaleState] = useState<AppLocale>(() => readPersistedLocale());

  useEffect(() => {
    if (activeI18n.language !== locale) {
      void activeI18n.changeLanguage(locale);
    }
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }, [activeI18n, locale]);

  const setLocale = useCallback((next: AppLocale | string) => {
    const normalized = normalizeLocale(next);
    setLocaleState(normalized);
  }, []);

  const toggleLocale = useCallback(() => {
    setLocaleState((prev) => {
      const idx = SUPPORTED_LOCALES.findIndex((item) => item.code === prev);
      const nextIdx = (idx + 1) % SUPPORTED_LOCALES.length;
      return SUPPORTED_LOCALES[nextIdx].code;
    });
  }, []);

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>) => {
      let text = i18nT(key);
      if (vars) {
        for (const [varKey, varValue] of Object.entries(vars)) {
          text = text.replace(new RegExp(`\\{${varKey}\\}`, 'g'), String(varValue));
        }
      }
      return text;
    },
    [i18nT],
  );
  const formatBdt = useCallback((amount: number) => formatBdtAmount(amount, locale), [locale]);
  const formatNumber = useCallback((value: number) => formatCount(value, locale), [locale]);
  const formatDateTime = useCallback(
    (iso: string, tz: 'Asia/Dhaka' | 'Europe/Belgrade' = 'Asia/Dhaka') =>
      formatDateTime12h(iso, locale, tz),
    [locale],
  );
  const formatDate = useCallback(
    (iso: string, tz: 'Asia/Dhaka' | 'Europe/Belgrade' = 'Asia/Dhaka') =>
      formatShortDate(iso, locale, tz),
    [locale],
  );

  const value = useMemo<LocalizationContextValue>(
    () => ({
      locale,
      setLocale,
      toggleLocale,
      t,
      formatBdt,
      formatNumber,
      formatDateTime,
      formatDate,
    }),
    [locale, setLocale, toggleLocale, t, formatBdt, formatNumber, formatDateTime, formatDate],
  );

  return <LocalizationContext.Provider value={value}>{children}</LocalizationContext.Provider>;
};

export const LocalizationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <I18nextProvider i18n={i18n}>
      <LocalizationBridge>{children}</LocalizationBridge>
    </I18nextProvider>
  );
};

export function useLocalization(): LocalizationContextValue {
  const ctx = useContext(LocalizationContext);
  if (!ctx) {
    throw new Error('useLocalization must be used within LocalizationProvider');
  }
  return ctx;
}
