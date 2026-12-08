/**
 * Gujarati (ગુજરાતી) translations.
 */
export const guTranslations = {
  app: {
    title: 'મંદિર ગરબા બુકિંગ',
    subtitle: 'નવરાત્રી પાસ અને ગેટ ચેક-ઇન',
    navBook: 'પાસ બુક કરો',
    navVolunteer: 'સ્વયંસેવક યાદી',
    navAdmin: 'આયોજક સેટિંગ્સ',
    languageLabel: 'ભાષા',
  },
  hero: {
    badge: 'ઓનલાઇન ફેસ્ટિવલ પાસ',
    heading: 'સાથે મળીને ગરબા ઉજવો',
    subheading:
      'તમારા પરિવાર અથવા ગ્રુપ માટે સેકન્ડોમાં બુક કરો. ઓલ-ડેઝ અને ચોક્કસ રાત્રીના પાસ મિક્સ કરો—ફેમિલી પાસની બચત આપમેળે લાગુ થાય છે.',
  },
  booking: {
    stepAllDays: 'ઓલ-ડેઝ ફેસ્ટિવલ પાસ',
    stepAllDaysDesc: 'જો કેટલાક મહેમાનો ઉત્સવની બધી રાત્રે આવવાના હોય.',
    stepPerDay: 'ચોક્કસ રાત્રી પાસ',
    stepPerDayDesc:
      'નીચે રાત્રી પસંદ કરો. એક જ રાત્રે {{adults}} પુખ્ત + {{children}} બાળકો આપમેળે ફેમિલી પાસ ({{price}}) માં બદલાઈ જાય છે!',
    stepDandiya: 'દાંડિયા સ્ટિક્સ',
    stepDandiyaDesc: 'મંદિરના ગેટ પર લેવા માટે દાંડિયાની જોડી રિઝર્વ કરો.',
    stepPayer: 'ચૂકવનારની વિગતો અને પેમેન્ટ',
    stepPayerDesc: 'ચૂકવણી કરનારની ઉંમર ઓછામાં ઓછી {{minAge}} વર્ષ હોવી જોઈએ.',
    adultLabel: 'પુખ્ત ({{minAge}}+ વર્ષ)',
    childLabel: 'બાળકો ({{minAge}}–{{maxAge}} વર્ષ)',
    infantLabel: '{{minAge}} વર્ષથી નાના (મફત)',
    dandiyaLabel: 'દાંડિયા સ્ટિક જોડી',
    clearAll: 'રીસેટ કરો',
    familySavingsBanner: 'સ્માર્ટ ફેમિલી પાસ {{count}}x લાગુ! તમે {{savings}} બચાવ્યા.',
    summaryTitle: 'લાઇવ બુકિંગ સારાંશ',
    emptySummary: 'કુલ રકમ જોવા માટે ઓછામાં ઓછો એક પાસ અથવા દાંડિયા પસંદ કરો.',
    totalLabel: 'કુલ ચૂકવવાપાત્ર',
    proceedToPay: 'પુષ્ટિ કરો અને {{total}} ચૂકવો',
    fullName: 'પૂરું નામ',
    email: 'ઈમેલ સરનામું',
    phone: 'ફોન નંબર',
    age: 'તમારી ઉંમર (વર્ષ)',
    notes: 'સ્વયંસેવકો માટે નોંધ (વૈકલ્પિક)',
    paymentMethod: 'ચૂકવણીની રીત (સિમ્યુલેટેડ)',
    simulatedNotice: 'ડેમો મોડ: કોઈ વાસ્તવિક પૈસા કપાતા નથી.',
  },
  confirmation: {
    title: 'બુકિંગ કન્ફર્મ થઈ ગયું!',
    codeLabel: 'કન્ફર્મેશન કોડ',
    showAtDoor: 'મંદિરના પ્રવેશદ્વાર પર સ્વયંસેવકોને આ કોડ બતાવો.',
    downloadReceipt: 'રસીદ ડાઉનલોડ કરો (JSON)',
    bookAnother: 'બીજું બુકિંગ કરો',
  },
  volunteer: {
    title: 'સ્વયંસેવક ડોર ચેક-ઇન',
    subtitle: 'કોણે શેના માટે પૈસા ચૂકવ્યા છે તેની લાઇવ યાદી.',
    searchPlaceholder: 'કોડ, નામ, ઈમેલ અથવા ફોનથી શોધો...',
    checkInBtn: 'ચેક-ઇન',
    undoCheckInBtn: 'ચેક-ઇન થઈ ગયું (રદ કરો)',
  },
  validation: {
    payerTooYoung: 'ચૂકવણી કરનારની ઉંમર ઓછામાં ઓછી {{minAge}} વર્ષ હોવી જોઈએ.',
    emptySelection: 'કૃપા કરીને ઓછામાં ઓછી એક ટિકિટ અથવા દાંડિયા પસંદ કરો.',
  },
} as const;
