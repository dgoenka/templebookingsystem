/**
 * Kannada (ಕನ್ನಡ) translations.
 */
export const knTranslations = {
  app: {
    title: 'ದೇವಾಲಯ ಗರ್ಬಾ ಬುಕಿಂಗ್',
    subtitle: 'ನವರಾತ್ರಿ ಪಾಸ್ ಮತ್ತು ದ್ವಾರ ಚೆಕ್-ಇನ್',
    navBook: 'ಪಾಸ್ ಬುಕ್ ಮಾಡಿ',
    navVolunteer: 'ಸ್ವಯಂಸೇವಕರ ಪಟ್ಟಿ',
    navAdmin: 'ಸಂಘಟಕರ ಸೆಟ್ಟಿಂಗ್‌ಗಳು',
    languageLabel: 'ಭಾಷೆ',
  },
  hero: {
    badge: 'ಆನ್‌ಲೈನ್ ಉತ್ಸವ ಪಾಸ್‌ಗಳು',
    heading: 'ಒಟ್ಟಾಗಿ ಗರ್ಬಾ ಆಚರಿಸೋಣ',
    subheading:
      'ನಿಮ್ಮ ಕುಟುಂಬ ಅಥವಾ ಗುಂಪಿಗಾಗಿ ಸೆಕೆಂಡುಗಳಲ್ಲಿ ಬುಕ್ ಮಾಡಿ. ಫ್ಯಾಮಿಲಿ ಪಾಸ್ ಉಳಿತಾಯವು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಅನ್ವಯವಾಗುತ್ತದೆ.',
  },
  booking: {
    stepAllDays: 'ಎಲ್ಲಾ ದಿನಗಳ ಉತ್ಸವ ಪಾಸ್‌ಗಳು',
    stepPerDay: 'ನಿರ್ದಿಷ್ಟ ರಾತ್ರಿ ಪಾಸ್‌ಗಳು',
    stepDandiya: 'ದಾಂಡಿಯಾ ಕೋಲುಗಳು',
    stepPayer: 'ಪಾವತಿದಾರರ ವಿವರಗಳು ಮತ್ತು ಪಾವತಿ',
    stepPayerDesc: 'ಪಾವತಿಸುವವರ ವಯಸ್ಸು ಕನಿಷ್ಠ {{minAge}} ವರ್ಷಗಳಾಗಿರಬೇಕು.',
    adultLabel: 'ವಯಸ್ಕರು ({{minAge}}+ ವರ್ಷ)',
    childLabel: 'ಮಕ್ಕಳು ({{minAge}}–{{maxAge}} ವರ್ಷ)',
    infantLabel: '{{minAge}} ವರ್ಷಕ್ಕಿಂತ ಕಡಿಮೆ (ಉಚಿತ)',
    dandiyaLabel: 'ದಾಂಡಿಯಾ ಜೋಡಿಗಳು',
    clearAll: 'ಮರುಹೊಂದಿಸಿ',
    summaryTitle: 'ಲೈವ್ ಬುಕಿಂಗ್ ಸಾರಾಂಶ',
    totalLabel: 'ಒಟ್ಟು ಮೊತ್ತ',
    proceedToPay: 'ದೃಢೀಕರಿಸಿ ಮತ್ತು {{total}} ಪಾವತಿಸಿ',
    fullName: 'ಪೂರ್ಣ ಹೆಸರು',
    email: 'ಇಮೇಲ್ ವಿಳಾಸ',
    phone: 'ಫೋನ್ ಸಂಖ್ಯೆ',
    age: 'ನಿಮ್ಮ ವಯಸ್ಸು',
    notes: 'ಟಿಪ್ಪಣಿಗಳು (ಐಚ್ಛಿಕ)',
  },
  confirmation: {
    title: 'ಬುಕಿಂಗ್ ದೃಢೀಕರಿಸಲಾಗಿದೆ!',
    codeLabel: 'ದೃಢೀಕರಣ ಕೋಡ್',
    showAtDoor: 'ದೇವಾಲಯದ ಪ್ರವೇಶ ದ್ವಾರದಲ್ಲಿ ಸ್ವಯಂಸೇವಕರಿಗೆ ಈ ಕೋಡ್ ತೋರಿಸಿ.',
    bookAnother: 'ಮತ್ತೊಂದು ಬುಕಿಂಗ್ ಮಾಡಿ',
  },
  volunteer: {
    title: 'ಸ್ವಯಂಸೇವಕರ ದ್ವಾರ ಚೆಕ್-ಇನ್',
    searchPlaceholder: 'ಕೋಡ್, ಹೆಸರು, ಇಮೇಲ್ ಅಥವಾ ಫೋನ್ ಮೂಲಕ ಹುಡುಕಿ...',
    checkInBtn: 'ಚೆಕ್-ಇನ್',
    undoCheckInBtn: 'ಚೆಕ್-ಇನ್ ಆಗಿದೆ (ರದ್ದು)',
  },
} as const;
