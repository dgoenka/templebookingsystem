import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { enTranslations } from './en';

const STORAGE_KEY = 'garba_preferred_locale';
const SUPPORTED = ['en', 'hi', 'bn', 'gu', 'ta', 'te', 'kn', 'ml'] as const;
type SupportedLocale = (typeof SUPPORTED)[number];

function normalizeLocale(value: string | null | undefined): SupportedLocale {
  return SUPPORTED.includes(value as SupportedLocale) ? (value as SupportedLocale) : 'en';
}

const savedLocale = normalizeLocale(
  typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_KEY) : 'en',
);

/**
 * Lazy locale loaders: English is bundled as the fallback; other locales
 * are fetched on demand (initial language + when the user switches), so
 * visitors don't pay parse cost for 7 unused languages.
 */
const localeLoaders: Record<
  Exclude<SupportedLocale, 'en'>,
  () => Promise<{ translations: unknown }>
> = {
  hi: async () => ({ translations: (await import('./hi')).hiTranslations }),
  bn: async () => ({ translations: (await import('./bn')).bnTranslations }),
  gu: async () => ({ translations: (await import('./gu')).guTranslations }),
  ta: async () => ({ translations: (await import('./ta')).taTranslations }),
  te: async () => ({ translations: (await import('./te')).teTranslations }),
  kn: async () => ({ translations: (await import('./kn')).knTranslations }),
  ml: async () => ({ translations: (await import('./ml')).mlTranslations }),
};

const loadedLocales = new Set<string>(['en']);

async function ensureLocaleLoaded(locale: string): Promise<void> {
  const normalized = normalizeLocale(locale);
  if (loadedLocales.has(normalized)) return;
  loadedLocales.add(normalized);
  try {
    const { translations } = await localeLoaders[
      normalized as Exclude<SupportedLocale, 'en'>
    ]();
    i18n.addResourceBundle(normalized, 'translation', translations, true, true);
  } catch {
    loadedLocales.delete(normalized);
  }
}

/**
 * Initializes i18next (English bundled, other locales lazy-loaded) and
 * persists a validated language selection in localStorage.
 */
i18n.use(initReactI18next).init({
  resources: {
    en: { translation: enTranslations },
  },
  lng: savedLocale,
  fallbackLng: 'en',
  interpolation: {
    escapeValue: false,
  },
});

// Load the initial non-English locale after init (non-blocking).
void ensureLocaleLoaded(savedLocale);

// Keep <html lang> in sync so screen readers use the right pronunciation
// rules and locale-aware CSS (Indic line-height) applies.
if (typeof document !== 'undefined') {
  document.documentElement.lang = savedLocale;
}

i18n.on('languageChanged', (lng) => {
  const normalized = normalizeLocale(lng);
  void ensureLocaleLoaded(normalized);
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(STORAGE_KEY, normalized);
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = normalized;
  }
});

export default i18n;
