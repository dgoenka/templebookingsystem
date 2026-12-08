/**
 * Bengali (বাংলা) translations.
 */
export const bnTranslations = {
  app: {
    title: 'মন্দির গরবা বুকিং',
    subtitle: 'নবরাত্রি পাস ও প্রবেশ চেক-ইন',
    navBook: 'পাস বুক করুন',
    navVolunteer: 'স্বেচ্ছাসেবক তালিকা',
    navAdmin: 'আয়োজক সেটিংস',
    languageLabel: 'ভাষা',
  },
  hero: {
    badge: 'অনলাইন উৎসব পাস',
    heading: 'একসাথে গরবা উদযাপন করুন',
    subheading:
      'পরিবার বা দলের জন্য কয়েক সেকেন্ডে বুক করুন। অল-ডেজ ও নির্দিষ্ট রাতের পাস মিশ্রিত করুন—ফ্যামিলি পাস ছাড় স্বয়ংক্রিয়ভাবে প্রয়োগ হয়।',
  },
  booking: {
    stepAllDays: 'অল-ডেজ উৎসব পাস',
    stepAllDaysDesc: 'যদি কিছু অতিথি উৎসবের প্রতিটি রাতে আসেন।',
    stepPerDay: 'নির্দিষ্ট রাতের পাস',
    stepPerDayDesc:
      'নিচে রাত নির্বাচন করুন। একই রাতে {{adults}} প্রাপ্তবয়স্ক + {{children}} শিশু স্বয়ংক্রিয়ভাবে ফ্যামিলি পাস ({{price}}) হয়ে যায়!',
    stepDandiya: 'ডান্ডিয়া স্টিকস',
    stepDandiyaDesc: 'মন্দিরের গেটে সংগ্রহের জন্য ডান্ডিয়া জোড়া রিজার্ভ করুন।',
    stepPayer: 'প্রদানকারীর তথ্য ও পেমেন্ট',
    stepPayerDesc: 'পেমেন্টকারীর বয়স কমপক্ষে {{minAge}} বছর হতে হবে।',
    adultLabel: 'প্রাপ্তবয়স্ক ({{minAge}}+ বছর)',
    childLabel: 'শিশু ({{minAge}}–{{maxAge}} বছর)',
    infantLabel: '{{minAge}} বছরের কম (বিনামূল্যে)',
    dandiyaLabel: 'ডান্ডিয়া স্টিক জোড়া',
    clearAll: 'রিসেট করুন',
    summaryTitle: 'লাইভ বুকিং সারসংক্ষেপ',
    emptySummary: 'মোট মূল্য দেখতে অন্তত একটি পাস বা ডান্ডিয়া নির্বাচন করুন।',
    totalLabel: 'মোট প্রদেয়',
    proceedToPay: 'নিশ্চিত করুন ও {{total}} প্রদান করুন',
    fullName: 'পূর্ণ নাম',
    email: 'ইমেল ঠিকানা',
    phone: 'ফোন নম্বর',
    age: 'আপনার বয়স (বছর)',
    notes: 'স্বেচ্ছাসেবকদের জন্য নোট (ঐচ্ছিক)',
    paymentMethod: 'পেমেন্ট পদ্ধতি (সিমুলেটেড)',
    simulatedNotice: 'ডেমো মোড: কোনো প্রকৃত অর্থ কাটা হবে না।',
  },
  confirmation: {
    title: 'বুকিং নিশ্চিত হয়েছে!',
    codeLabel: 'নিশ্চিতকরণ কোড',
    showAtDoor: 'মন্দিরের প্রবেশপথে স্বেচ্ছাসেবকদের এই কোড দেখান।',
    downloadReceipt: 'রসিদ ডাউনলোড করুন (JSON)',
    bookAnother: 'আরেকটি বুকিং করুন',
  },
  volunteer: {
    title: 'স্বেচ্ছাসেবক গেট চেক-ইন',
    subtitle: 'কে কীসের জন্য অর্থ প্রদান করেছে তার লাইভ তালিকা।',
    searchPlaceholder: 'কোড, নাম, ইমেল বা ফোন দিয়ে খুঁজুন...',
    checkInBtn: 'চেক-ইন',
    undoCheckInBtn: 'চেক-ইন হয়েছে (বাতিল)',
  },
  validation: {
    payerTooYoung: 'পেমেন্টকারীর বয়স কমপক্ষে {{minAge}} বছর হতে হবে।',
    emptySelection: 'অন্তত একটি টিকিট বা ডান্ডিয়া জোড়া নির্বাচন করুন।',
  },
} as const;
