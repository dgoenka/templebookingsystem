/**
 * Supported language codes for the Garba Festival Booking System.
 * Covers English plus major Indian regional languages requested for temple attendees.
 */
export type SupportedLocale = 'en' | 'hi' | 'bn' | 'gu' | 'ta' | 'te' | 'kn' | 'ml';

/**
 * Metadata describing a supported UI language.
 */
export interface LocaleMetadata {
  /** ISO 639-1 language code. */
  code: SupportedLocale;
  /** Native script display name (e.g., "ગુજરાતી"). */
  nativeName: string;
  /** English display name (e.g., "Gujarati"). */
  englishName: string;
}

/**
 * Ordered list of all supported languages for the language selector.
 */
export const SUPPORTED_LOCALES: readonly LocaleMetadata[] = [
  { code: 'en', nativeName: 'English', englishName: 'English' },
  { code: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi' },
  { code: 'bn', nativeName: 'বাংলা', englishName: 'Bengali' },
  { code: 'gu', nativeName: 'ગુજરાતી', englishName: 'Gujarati' },
  { code: 'ta', nativeName: 'தமிழ்', englishName: 'Tamil' },
  { code: 'te', nativeName: 'తెలుగు', englishName: 'Telugu' },
  { code: 'kn', nativeName: 'ಕನ್ನಡ', englishName: 'Kannada' },
  { code: 'ml', nativeName: 'മലയാളം', englishName: 'Malayalam' },
] as const;
