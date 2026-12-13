import { normalizeLocale, type AppLocale } from '../design-system/tokens/ow09Tokens';
import { EN_TRANSLATIONS, type TranslationDictionary, type TranslationKey } from './locales/en';
import { BN_BD_TRANSLATIONS } from './locales/bn-BD';
import { SR_CYRL_RS_TRANSLATIONS } from './locales/sr-Cyrl-RS';

export type { TranslationDictionary, TranslationKey };

export const TRANSLATIONS: Record<AppLocale, TranslationDictionary> = {
  en: EN_TRANSLATIONS,
  'bn-BD': BN_BD_TRANSLATIONS,
  'sr-Cyrl-RS': SR_CYRL_RS_TRANSLATIONS,
};

export function getTranslation(locale: AppLocale | string, key: TranslationKey): string {
  const normalized = normalizeLocale(locale);
  return TRANSLATIONS[normalized][key] ?? TRANSLATIONS.en[key];
}
