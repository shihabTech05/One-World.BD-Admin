import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { AppLocale } from '../design-system/tokens/ow09Tokens';
import { getTranslation, type TranslationKey } from './translations';
import {
  formatBdtAmount,
  formatCount,
  formatDateTime12h,
  formatShortDate,
} from '../utilities/formatters';

export interface LocalizationContextValue {
  locale: AppLocale;
  setLocale: (locale: AppLocale) => void;
  toggleLocale: () => void;
  t: (key: TranslationKey) => string;
  formatBdt: (amount: number) => string;
  formatNumber: (value: number) => string;
  formatDateTime: (iso: string, tz?: 'Asia/Dhaka' | 'Europe/Belgrade') => string;
  formatDate: (iso: string, tz?: 'Asia/Dhaka' | 'Europe/Belgrade') => string;
}

const LocalizationContext = createContext<LocalizationContextValue | null>(null);

const LOCALE_PREF_KEY = 'owbd_ui_locale';

export const LocalizationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [locale, setLocaleState] = useState<AppLocale>(() => {
    try {
      const saved = window.localStorage.getItem(LOCALE_PREF_KEY);
      return saved === 'bn' ? 'bn' : 'en';
    } catch {
      return 'en';
    }
  });

  useEffect(() => {
    document.documentElement.lang = locale;
    try {
      window.localStorage.setItem(LOCALE_PREF_KEY, locale);
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }, [locale]);

  const setLocale = useCallback((next: AppLocale) => {
    setLocaleState(next);
  }, []);

  const toggleLocale = useCallback(() => {
    setLocaleState((prev) => (prev === 'en' ? 'bn' : 'en'));
  }, []);

  const t = useCallback((key: TranslationKey) => getTranslation(locale, key), [locale]);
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

export function useLocalization(): LocalizationContextValue {
  const ctx = useContext(LocalizationContext);
  if (!ctx) {
    throw new Error('useLocalization must be used within LocalizationProvider');
  }
  return ctx;
}
