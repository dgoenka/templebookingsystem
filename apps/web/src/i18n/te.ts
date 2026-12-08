/**
 * Telugu (తెలుగు) translations.
 */
export const teTranslations = {
  app: {
    title: 'ఆలయ గర్బా బుకింగ్',
    subtitle: 'నవరాత్రి పాస్ & ద్వార చెక్-ఇన్',
    navBook: 'పాస్‌లు బుక్ చేయండి',
    navVolunteer: 'వాలంటీర్ జాబితా',
    navAdmin: 'నిర్వాహక సెట్టింగ్‌లు',
    languageLabel: 'భాష',
  },
  hero: {
    badge: 'ఆన్‌లైన్ పండుగ పాస్‌లు',
    heading: 'కలిసి గర్బా వేడుక జరుపుకుందాం',
    subheading:
      'మీ కుటుంబం లేదా బృందం కోసం క్షణాల్లో బుక్ చేయండి. ఫ్యామిలీ పాస్ తగ్గింపు ఆటోమేటిక్‌గా వర్తిస్తుంది.',
  },
  booking: {
    stepAllDays: 'అన్ని రోజుల పండుగ పాస్‌లు',
    stepPerDay: 'ప్రత్యేక రాత్రి పాస్‌లు',
    stepDandiya: 'దాండియా కర్రలు',
    stepPayer: 'చెల్లింపుదారు వివరాలు & చెల్లింపు',
    stepPayerDesc: 'చెల్లించే వ్యక్తి వయస్సు కనీసం {{minAge}} సంవత్సరాలు ఉండాలి.',
    adultLabel: 'పెద్దలు ({{minAge}}+ సం.)',
    childLabel: 'పిల్లలు ({{minAge}}–{{maxAge}} సం.)',
    infantLabel: '{{minAge}} సం. లోపు (ఉచితం)',
    dandiyaLabel: 'దాండియా జతలు',
    clearAll: 'రీసెట్',
    summaryTitle: 'లైవ్ బుకింగ్ సారాంశం',
    totalLabel: 'మొత్తం చెల్లించవలసినది',
    proceedToPay: 'నిర్ధారించి {{total}} చెల్లించండి',
    fullName: 'పూర్తి పేరు',
    email: 'ఇమెయిల్ చిరునామా',
    phone: 'ఫోన్ నంబర్',
    age: 'మీ వయస్సు',
    notes: 'వాలంటీర్లకు గమనికలు (ఐచ్ఛికం)',
  },
  confirmation: {
    title: 'బుకింగ్ నిర్ధారించబడింది!',
    codeLabel: 'నిర్ధారణ కోడ్',
    showAtDoor: 'ఆలయ ప్రవేశ ద్వారం వద్ద వాలంటీర్లకు ఈ కోడ్ చూపించండి.',
    bookAnother: 'మరొక బుకింగ్ చేయండి',
  },
  volunteer: {
    title: 'వాలంటీర్ ద్వార చెక్-ఇన్',
    searchPlaceholder: 'కోడ్, పేరు, ఇమెయిల్ లేదా ఫోన్‌తో వెతకండి...',
    checkInBtn: 'చెక్-ఇన్',
    undoCheckInBtn: 'చెక్-ఇన్ అయింది (రద్దు)',
  },
} as const;
