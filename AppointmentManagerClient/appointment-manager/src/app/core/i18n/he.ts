// src/app/core/i18n/he.ts
// ─────────────────────────────────────────────────────────────────────────────
// מילון העברית – המקור לכל המפתחות.
// המילון האנגלי (en.ts) מוגדר מהטיפוס של המילון הזה, כך שמפתח חסר באנגלית
// יכשיל את הקומפילציה.
//
// מוסיפים כאן מפתחות בהדרגה, לפי אזור (common, header, auth, booking...).
// טקסט עם ערכים משתנים כותבים עם {{שם}} ומעבירים ל-I18nService.format().
// ─────────────────────────────────────────────────────────────────────────────

export const he = {
  lang: {
    /** שם השפה בשפה עצמה – לתצוגה בבורר */
    he: 'עברית',
    en: 'English',
    /** תווית נגישות לבורר השפה */
    switchLabel: 'שינוי שפה'
  },
  common: {
    back: 'חזרה',
    loading: 'טוען...',
    today: 'היום',
    tomorrow: 'מחר',
    close: 'סגור',
    cancel: 'ביטול',
    save: 'שמירה',
    /** שמות הימים, מראשון עד שבת */
    dayNames: ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'],
    /** שמות ימים מקוצרים לכותרות הלוח החודשי */
    dayNamesShort: ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'],
    morning: 'בוקר',
    evening: 'ערב',
    minutes: '{{count}} דקות',
    /** טקסט שגיאה כללי כשהשרת לא החזיר הסבר */
    genericError: 'אירעה שגיאה. נסי שוב.'
  },
  header: {
    bookAppointment: 'קביעת תור',
    myAppointments: 'התורים שלי',
    swapBoard: 'תורים פנויים',
    policy: 'כללי המערכת',
    calendar: 'יומן',
    clients: 'לקוחות',
    swapManagement: 'העברות תורים',
    settings: 'הגדרות',
    greeting: 'שלום, {{name}}',
    logout: 'יציאה'
  },
  chatbot: {
    open: "פתח צ'אט עזרה",
    close: "סגור צ'אט",
    dialogLabel: 'עוזר וירטואלי',
    title: 'עוזר SmartClinic',
    subtitle: 'זמין לעזור',
    placeholder: 'כתוב הודעה...',
    inputLabel: "הודעה לצ'אטבוט",
    send: 'שלח',
    welcome: 'שלום! אני העוזר הווירטואלי של SmartClinic 👋\nאיך אוכל לעזור לך היום?',
    error: 'מצטער, אירעה שגיאה. אנא נסי שנית.'
  },
  dialogs: {
    cancelTitle: 'ביטול תור',
    cancelQuestion: 'האם לבטל את התור?',
    cancelConfirm: 'כן, בטל',
    publishTitle: 'פרסום תור פנוי',
    publishRulesTitle: 'לפני שמאשרים — חשוב לדעת:',
    publishRule1: 'כל לקוחה יכולה לקחת את התור — לאחר שהתור נלקח, <strong>לא תוכלי להגיע</strong> למרפאה.',
    publishRule2: 'אם אף לקוחה לא תיקח את התור — <strong>את עדיין חייבת להגיע לטיפול</strong>. אי-הגעה תחויב בקנס, ללא יוצא מן הכלל.',
    publishConfirm: 'מאשרת ומפרסמת',
    swapTitle: 'קביעת תור מלוח הפנויים',
    swapWarningTitle: 'לא ניתן לבטל תור זה לאחר הקביעה',
    swapWarning: 'תור זה מתקיים תוך פחות מ-24 שעות — מדיניות הביטול אינה חלה עליו וייגבה <strong>קנס ביטול מלא</strong> אם לא תגיעי.',
    swapConfirm: 'הבנתי, קבלי את התור'
  },
  monthPicker: {
    prev: 'החודש הקודם',
    next: 'החודש הבא',
    loadFailed: 'לא הצלחנו לטעון את העומס בחודש. הלוח השבועי עדיין מעודכן.',
    availabilityFailed: 'לא הצלחנו לטעון כמה מקום יש בכל יום. אפשר לבחור שעה בלוח השבועי.',
    legendBooked: 'כמה מהמשמרת תפוס',
    legendAlmostFull: 'כמעט מלא',
    legendNoShift: 'אין משמרת',
    legendMany: 'הרבה מקום',
    legendFew: 'מעט מקום',
    legendNone: 'אין מקום',
    mine: 'התור שלי',
    ariaDay: 'יום {{day}}, {{hebrew}}, {{gregorian}}',
    freeOne: 'שעה פנויה אחת',
    freeMany: '{{count}} שעות פנויות',
    noRoom: 'אין מקום',
    hasAppointment: 'יש לך תור',
    noShift: 'אין משמרת',
    apptOne: 'תור אחד',
    apptMany: '{{count}} תורים',
    booked: '{{percent}}% תפוס'
  },
  policy: {
    title: 'כללי המערכת ומדיניות קביעת תורים',
    pageSubtitle: 'אנא קראי בעיון לפני השימוש במערכת',
    modalSubtitle: 'יש לקרוא ולאשר לפני הכניסה למערכת',
    backHome: 'חזרה לדף הבית',
    confirmNote: 'בלחיצה על "קראתי ואני מסכימה" את מאשרת שקראת והבנת את כל הכללים.',
    accept: 'קראתי ואני מסכימה ✓',
    /** הסעיפים. טקסט הפריט יכול לכלול <strong>; warning = פריט מודגש באדום */
    sections: [
      { title: 'קביעת תור', items: [
        { html: 'ניתן לקבוע תורים רק בתוך שעות הפעילות המוגדרות.' },
        { html: 'קביעת תור ליום המחרת אפשרית עד השעה 23:00 בלילה.' },
        { html: 'משך הטיפול המקסימלי נקבע אוטומטית על ידי המערכת: עד שעתיים בשעות הבוקר, עד 40 דקות בשעות הערב.' }
      ] },
      { title: 'ביטול ושינוי תור', items: [
        { html: 'ניתן לבטל תור עד <strong>24 שעות לפני מועד הטיפול</strong> בלבד.' },
        { html: 'לא ניתן לשנות מועד תור קיים; יש לבטל ולקבוע מחדש.' },
        { html: 'לקוחה שלא ביטלה את תורה לפחות 24 שעות מראש ולא הגיעה לטיפול — <strong>תחויב אוטומטית ב-50% מעלות הטיפול.</strong>', warning: true }
      ] },
      { title: 'הגעה לטיפול', items: [
        { html: 'יש להגיע בשעה הנקובה.' },
        { html: 'איחור של מעל 10 דקות — <strong>קנס בגובה 50% מעלות זמן האיחור,</strong> ועשוי לגרום לביטול הטיפול.', warning: true }
      ] },
      { title: 'תזכורות ותקשורת', items: [
        { html: 'המערכת שולחת תזכורת אימייל לפני כל תור — אנא ודאי שכתובת הדוא"ל נכונה.' },
        { html: 'לשאלות ופניות נוספות ניתן לפנות ישירות אל הקליניקה.' }
      ] },
      { title: 'כללי שימוש', items: [
        { html: 'חשבון המשתמשת הוא אישי — אין להעביר פרטי כניסה לאחרים.' },
        { html: 'מידע אישי (שם, טלפון, אימייל) ישמש אך ורק לניהול התורים.' },
        { html: 'שימוש לרעה במערכת עשוי לגרום לחסימת החשבון.' }
      ] }
    ] as { title: string; items: { html: string; warning?: boolean }[] }[]
  },
  holidays: {
    roshHashanah: 'ראש השנה',
    tzomGedaliah: 'צום גדליה',
    yomKippur: 'יום כיפור',
    sukkot: 'סוכות',
    cholHamoedSukkot: 'חול המועד סוכות',
    hoshanaRabbah: 'הושענא רבה',
    sheminiAtzeret: 'שמיני עצרת / שמחת תורה',
    hanukkah: 'חנוכה',
    asaraBeTevet: 'עשרה בטבת',
    tuBishvat: 'ט"ו בשבט',
    taanitEsther: 'תענית אסתר',
    purim: 'פורים',
    shushanPurim: 'שושן פורים',
    pesach: 'פסח',
    cholHamoedPesach: 'חול המועד פסח',
    shviiShelPesach: 'שביעי של פסח',
    yomHashoah: 'יום השואה',
    yomHazikaron: 'יום הזיכרון',
    yomHaatzmaut: 'יום העצמאות',
    lagBaomer: 'ל"ג בעומר',
    yomYerushalayim: 'יום ירושלים',
    shavuot: 'שבועות',
    shivaAsarBeTammuz: 'י"ז בתמוז',
    tishaBeAv: 'תשעה באב',
    tuBeAv: 'ט"ו באב'
  },
  errors: {
    /** הודעות לפי קוד השגיאה שהשרת מחזיר (ProblemDetails.title / Error.code). {{...}} = ערך מ-params */
    'User.PhoneExists': 'כבר קיימת לקוחה עם מספר הטלפון הזה.',
    'User.NotFound': 'הלקוחה לא נמצאה.',
    'Settings.NotFound': 'הגדרות מערכת לא נמצאו.',
    'Count.Invalid': 'אפשר לבקש בין שעה אחת ל-10 שעות.',
    'Block.NotFound': 'הבלוק הנבחר כבר אינו פנוי במערכת.',
    'Block.TooShort': 'הבלוק קצר מדי למשך הטיפול שנבחר.',
    'Appointment.PastDate': 'לא ניתן לקבוע תור לזמן שעבר.',
    'Appointment.InvalidInterval': 'הזמן חייב להיות בכפולות של 5 דקות.',
    'Appointment.TooLong': 'בשעה זו ניתן לקבוע מקסימום {{max}} דקות.',
    'Appointment.NoSlot': 'הזמן שנבחר אינו זמין או גולש מחוץ למשמרת.',
    'Appointment.SmallGap': 'הבחירה משאירה חור קטן מדי ביומן (פחות מ-15 דקות).',
    'Appointment.CannotCancel': 'לא ניתן לבטל תור פחות מ-24 שעות לפני המועד.',
    'Appointment.LateNightCutoff': 'הזמנת תורים ליום המחרת נסגרת בשעה 23:00. אנא צרי קשר ישירות עם המרפאה.',
    'Appointment.InvalidDuration': 'משך התור חייב להיות לפחות 5 דקות, בקפיצות של 5 דקות.',
    'Appointment.SlotTaken': 'התור נתפס על ידי משתמש אחר.',
    'Appointment.NotFound': 'התור המבוקש לא נמצא.',
    'Appointment.WeekendNotAllowed': 'לא ניתן לקבוע תורים בימי שישי ושבת.',
    'Appointment.InvalidStartTime': 'פורמט שעת התחלה לא תקין.',
    'Auth.UserAlreadyExists': 'משתמש עם אימייל זה כבר קיים במערכת.',
    'Auth.InvalidCredentials': 'אימייל או סיסמה שגויים.',
    'Auth.Unauthorized': 'אין לך הרשאה לבצע פעולה זו.',
    'Auth.UserNotFound': 'המשתמש המבוקש לא נמצא במערכת.',
    'Auth.InvalidGoogleToken': 'אימות מול Google נכשל.',
    'Auth.GoogleAccountNotFound': 'לא נמצא חשבון עם כתובת המייל הזו. יש להירשם דרך טופס ההרשמה.',
    'Auth.PhoneNotApproved': 'מספר הטלפון אינו מורשה להרשמה. יש לפנות למנהלת כדי שתוסיף אותו.',
    'Auth.PhoneAlreadyRegistered': 'מספר הטלפון הזה כבר רשום במערכת. יש להתחבר עם האימייל והסיסמה.',
    'SwapOffer.NotFound': 'ההצעה המבוקשת לא נמצאה.',
    'SwapOffer.AlreadyOffered': 'תור זה כבר מוצע להעברה.',
    'SwapOffer.NotYourOffer': 'אין לך הרשאה לבטל הצעה זו.',
    'SwapOffer.OfferNotActive': 'ההצעה כבר אינה פעילה.',
    'SwapOffer.CannotAcceptOwn': 'לא ניתן לקבל תור שהצעת בעצמך.',
    'SwapOffer.AppointmentExpired': 'זמן התור עבר ולא ניתן להעבירו.',
    'SwapOffer.NotWithin24Hours': 'ניתן להציע להעברה רק תורים שבמסגרת 24 השעות הקרובות.',
    'SwapOffer.AppointmentNotFound': 'התור המבוקש לא נמצא.',
    'SwapOffer.NotYourAppointment': 'תור זה אינו שלך.',
    'SwapOffer.AppointmentCancelled': 'התור בוטל ולכן אינו זמין עוד להעברה.',
    'SwapOffer.InvalidTargetClient': 'אפשר להעביר תור רק ללקוחה.',
    'SwapOffer.SameClient': 'התור כבר שייך ללקוחה הזו.',
    'SwapOffer.TargetClientNotFound': 'לקוחת היעד לא נמצאה.',
    'WorkShift.NotFound': 'המשמרת המבוקשת לא נמצאה.',
    'WorkShift.Overlap': 'קיימת כבר משמרת בחלק מהזמן שנבחר.',
    'WorkShift.InvalidTime': 'שעת סיום חייבת להיות אחרי שעת התחלה.',
    'WorkShift.WeekendNotAllowed': 'לא ניתן להוסיף משמרות בימי שישי ושבת.',
    'Server.Error': 'אירעה שגיאה בשרת. נסי שוב מאוחר יותר.',
    'RateLimit': 'יותר מדי בקשות. נסי שוב בעוד רגע.'
  }
};

/** מבנה המילון – כל מילון אחר חייב להתאים לו */
export type Dictionary = typeof he;
