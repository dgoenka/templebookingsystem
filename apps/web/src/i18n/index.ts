import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { enTranslations } from './en';
import { hiTranslations } from './hi';
import { bnTranslations } from './bn';
import { guTranslations } from './gu';
import { taTranslations } from './ta';
import { teTranslations } from './te';
import { knTranslations } from './kn';
import { mlTranslations } from './ml';

const STORAGE_KEY = 'garba_preferred_locale';

const savedLocale =
  typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_KEY) ?? 'en' : 'en';

/**
 * Initializes i18next with all 8 supported languages (English + 7 Indian languages)
 * and persists language selection in localStorage.
 */
i18n.use(initReactI18next).init({
  resources: {
    en: { translation: enTranslations },
    hi: { translation: hiTranslations },
    bn: { translation: bnTranslations },
    gu: { translation: guTranslations },
    ta: { translation: taTranslations },
    te: { translation: teTranslations },
    kn: { translation: knTranslations },
    ml: { translation: mlTranslations },
  },
  lng: savedLocale,
  fallbackLng: 'en',
  interpolation: {
    escapeValue: false,
  },
});

i18n.on('languageChanged', (lng) => {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(STORAGE_KEY, lng);
  }
});

export default i18n;
