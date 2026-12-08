/**
 * Malayalam (മലയാളം) translations.
 */
export const mlTranslations = {
  app: {
    title: 'ക്ഷേത്ര ഗർബ ബുക്കിംഗ്',
    subtitle: 'നവരാത്രി പാസ് & പ്രവേശന ചെക്ക്-ഇൻ',
    navBook: 'പാസുകൾ ബുക്ക് ചെയ്യുക',
    navVolunteer: 'വോളണ്ടിയർ പട്ടിക',
    navAdmin: 'സംഘാടക ക്രമീകരണങ്ങൾ',
    languageLabel: 'ഭാഷ',
  },
  hero: {
    badge: 'ഓൺലൈൻ ഉത്സവ പാസുകൾ',
    heading: 'ഒന്നിച്ച് ഗർബ ആഘോഷിക്കാം',
    subheading:
      'നിങ്ങളുടെ കുടുംബത്തിനോ ഗ്രൂപ്പിനോ സെക്കൻഡുകൾക്കുള്ളിൽ ബുക്ക് ചെയ്യുക. ഫാമിലി പാസ് ഇളവ് സ്വയമേവ ലഭിക്കും.',
  },
  booking: {
    stepAllDays: 'എല്ലാ ദിവസത്തെയും ഉത്സവ പാസുകൾ',
    stepPerDay: 'പ്രത്യേക രാത്രി പാസുകൾ',
    stepDandiya: 'ദണ്ഡിയ വടികൾ',
    stepPayer: 'പണമടയ്ക്കുന്നയാളുടെ വിവരങ്ങളും പേയ്‌മെന്റും',
    stepPayerDesc: 'പണമടയ്ക്കുന്നയാൾക്ക് കുറഞ്ഞത് {{minAge}} വയസ്സ് ഉണ്ടായിരിക്കണം.',
    adultLabel: 'മുതിർന്നവർ ({{minAge}}+ വയസ്സ്)',
    childLabel: 'കുട്ടികൾ ({{minAge}}–{{maxAge}} വയസ്സ്)',
    infantLabel: '{{minAge}} വയസ്സിന് താഴെ (സൗജന്യം)',
    dandiyaLabel: 'ദണ്ഡിയ ജോഡികൾ',
    clearAll: 'റീസെറ്റ്',
    summaryTitle: 'ലൈവ് ബുക്കിംഗ് സംഗ്രഹം',
    totalLabel: 'ആകെ തുക',
    proceedToPay: 'സ്ഥിരീകരിച്ച് {{total}} അടയ്ക്കുക',
    fullName: 'പൂർണ്ണ നാമം',
    email: 'ഇമെയിൽ വിലാസം',
    phone: 'ഫോൺ നമ്പർ',
    age: 'നിങ്ങളുടെ പ്രായം',
    notes: 'കുറിപ്പുകൾ (ഓപ്ഷണൽ)',
  },
  confirmation: {
    title: 'ബുക്കിംഗ് സ്ഥിരീകരിച്ചു!',
    codeLabel: 'സ്ഥിരീകരണ കോഡ്',
    showAtDoor: 'ക്ഷേത്ര കവാടത്തിൽ വോളണ്ടിയർമാരെ ഈ കോഡ് കാണിക്കുക.',
    bookAnother: 'മറ്റൊരു ബുക്കിംഗ് നടത്തുക',
  },
  volunteer: {
    title: 'വോളണ്ടിയർ പ്രവേശന ചെക്ക്-ഇൻ',
    searchPlaceholder: 'കോഡ്, പേര്, ഇമെയിൽ അല്ലെങ്കിൽ ഫോൺ വഴി തിരയുക...',
    checkInBtn: 'ചെക്ക്-ഇൻ',
    undoCheckInBtn: 'ചെക്ക്-ഇൻ ചെയ്തു (തിരിച്ചെടുക്കുക)',
  },
} as const;
