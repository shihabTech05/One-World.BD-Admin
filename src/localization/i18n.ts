import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { normalizeLocale, type AppLocale } from '../design-system/tokens/ow09Tokens';
import { EN_TRANSLATIONS } from './locales/en';
import { BN_BD_TRANSLATIONS } from './locales/bn-BD';
import { SR_CYRL_RS_TRANSLATIONS } from './locales/sr-Cyrl-RS';

export const LOCALE_STORAGE_KEY = 'owbd_ui_locale';

export function readPersistedLocale(): AppLocale {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return normalizeLocale(window.localStorage.getItem(LOCALE_STORAGE_KEY));
    }
  } catch {
    // Restricted storage environment
  }
  return 'en';
}

export const I18N_RESOURCES = {
  en: { translation: EN_TRANSLATIONS },
  'bn-BD': { translation: BN_BD_TRANSLATIONS },
  'sr-Cyrl-RS': { translation: SR_CYRL_RS_TRANSLATIONS },
} as const;

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    resources: I18N_RESOURCES,
    lng: readPersistedLocale(),
    fallbackLng: 'en',
    supportedLngs: ['en', 'bn-BD', 'sr-Cyrl-RS'],
    load: 'currentOnly',
    interpolation: {
      escapeValue: false,
    },
    react: {
      useSuspense: false,
    },
  });
}

export default i18n;
