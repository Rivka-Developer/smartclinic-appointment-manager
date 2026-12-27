// src/app/core/i18n/en.ts
// ─────────────────────────────────────────────────────────────────────────────
// המילון האנגלי. הטיפוס Dictionary מחייב את אותם מפתחות בדיוק כמו בעברית.
// ─────────────────────────────────────────────────────────────────────────────

import { Dictionary } from './he';

export const en: Dictionary = {
  lang: {
    he: 'עברית',
    en: 'English',
    switchLabel: 'Change language'
  },
  common: {
    back: 'Back',
    loading: 'Loading...',
    today: 'Today',
    tomorrow: 'Tomorrow',
    close: 'Close',
    cancel: 'Cancel',
    save: 'Save',
    dayNames: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    dayNamesShort: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    morning: 'Morning',
    evening: 'Evening',
    minutes: '{{count}} min',
    genericError: 'Something went wrong. Please try again.'
  },
  header: {
    bookAppointment: 'Book',
    myAppointments: 'My appointments',
    swapBoard: 'Open slots',
    policy: 'Policy',
    calendar: 'Calendar',
    clients: 'Clients',
    swapManagement: 'Transfers',
    settings: 'Settings',
    greeting: 'Hello, {{name}}',
    logout: 'Log out'
  },
  chatbot: {
    open: 'Open help chat',
    close: 'Close chat',
    dialogLabel: 'Virtual assistant',
    title: 'SmartClinic Assistant',
    subtitle: 'Here to help',
    placeholder: 'Type a message...',
    inputLabel: 'Message to the chatbot',
    send: 'Send',
    welcome: "Hi! I'm the SmartClinic virtual assistant 👋\nHow can I help you today?",
    error: 'Sorry, something went wrong. Please try again.'
  },
  dialogs: {
    cancelTitle: 'Cancel appointment',
    cancelQuestion: 'Cancel this appointment?',
    cancelConfirm: 'Yes, cancel',
    publishTitle: 'Offer this slot',
    publishRulesTitle: 'Before you confirm, please note:',
    publishRule1: 'Any client can take this slot. Once it is taken, <strong>you will not be able to come</strong> to the clinic.',
    publishRule2: 'If no client takes the slot, <strong>you still have to come to your appointment</strong>. A no-show is charged a fee, with no exceptions.',
    publishConfirm: 'Confirm and offer',
    swapTitle: 'Book from open slots',
    swapWarningTitle: 'This appointment cannot be cancelled once booked',
    swapWarning: 'This appointment is less than 24 hours away. The cancellation policy does not apply, and a <strong>full cancellation fee</strong> will be charged if you do not come.',
    swapConfirm: 'I understand, book it'
  },
  monthPicker: {
    prev: 'Previous month',
    next: 'Next month',
    loadFailed: "We couldn't load this month's workload. The weekly calendar is still up to date.",
    availabilityFailed: "We couldn't load how much room each day has. You can still pick a time in the weekly calendar.",
    legendBooked: 'Share of shift booked',
    legendAlmostFull: 'Almost full',
    legendNoShift: 'No shift',
    legendMany: 'Plenty of room',
    legendFew: 'Little room',
    legendNone: 'No room',
    mine: 'My appointment',
    ariaDay: '{{day}}, {{gregorian}}, {{hebrew}}',
    freeOne: 'One free time',
    freeMany: '{{count}} free times',
    noRoom: 'No room',
    hasAppointment: 'You have an appointment',
    noShift: 'No shift',
    apptOne: 'One appointment',
    apptMany: '{{count}} appointments',
    booked: '{{percent}}% booked'
  },
  policy: {
    title: 'System rules and booking policy',
    pageSubtitle: 'Please read carefully before using the system',
    modalSubtitle: 'Please read and accept before entering the system',
    backHome: 'Back to home',
    confirmNote: 'By clicking "I have read and agree" you confirm that you have read and understood all the rules.',
    accept: 'I have read and agree ✓',
    sections: [
      { title: 'Booking', items: [
        { html: 'Appointments can only be booked within the set working hours.' },
        { html: 'Appointments for the next day can be booked until 11:00 PM.' },
        { html: 'The maximum treatment length is set automatically by the system: up to two hours in the morning and up to 40 minutes in the evening.' }
      ] },
      { title: 'Cancelling and changing', items: [
        { html: 'An appointment can be cancelled only up to <strong>24 hours before it starts</strong>.' },
        { html: 'An existing appointment cannot be moved; cancel it and book a new one.' },
        { html: 'A client who did not cancel at least 24 hours in advance and did not come <strong>will automatically be charged 50% of the treatment price.</strong>', warning: true }
      ] },
      { title: 'Arriving', items: [
        { html: 'Please arrive on time.' },
        { html: 'Arriving more than 10 minutes late <strong>incurs a fee of 50% of the cost of the late time,</strong> and may cause the treatment to be cancelled.', warning: true }
      ] },
      { title: 'Reminders and contact', items: [
        { html: 'The system sends an email reminder before every appointment, so please make sure your email address is correct.' },
        { html: 'For questions and other requests, contact the clinic directly.' }
      ] },
      { title: 'Terms of use', items: [
        { html: 'Your account is personal. Do not share your login details with others.' },
        { html: 'Personal information (name, phone, email) is used only to manage appointments.' },
        { html: 'Misuse of the system may lead to the account being blocked.' }
      ] }
    ]
  },
  holidays: {
    roshHashanah: 'Rosh Hashanah',
    tzomGedaliah: 'Fast of Gedaliah',
    yomKippur: 'Yom Kippur',
    sukkot: 'Sukkot',
    cholHamoedSukkot: 'Chol Hamoed Sukkot',
    hoshanaRabbah: 'Hoshana Rabbah',
    sheminiAtzeret: 'Shemini Atzeret / Simchat Torah',
    hanukkah: 'Hanukkah',
    asaraBeTevet: 'Asara B\'Tevet',
    tuBishvat: 'Tu BiShvat',
    taanitEsther: 'Fast of Esther',
    purim: 'Purim',
    shushanPurim: 'Shushan Purim',
    pesach: 'Pesach',
    cholHamoedPesach: 'Chol Hamoed Pesach',
    shviiShelPesach: 'Seventh day of Pesach',
    yomHashoah: 'Yom HaShoah',
    yomHazikaron: 'Yom HaZikaron',
    yomHaatzmaut: 'Yom HaAtzmaut',
    lagBaomer: 'Lag BaOmer',
    yomYerushalayim: 'Yom Yerushalayim',
    shavuot: 'Shavuot',
    shivaAsarBeTammuz: '17th of Tammuz',
    tishaBeAv: "Tisha B'Av",
    tuBeAv: "Tu B'Av"
  },
  errors: {
    'User.PhoneExists': 'A client with this phone number already exists.',
    'User.NotFound': 'The client was not found.',
    'Settings.NotFound': 'System settings were not found.',
    'Count.Invalid': 'You can request between 1 and 10 times.',
    'Block.NotFound': 'The selected time is no longer available.',
    'Block.TooShort': 'The selected time is too short for this treatment length.',
    'Appointment.PastDate': 'You can\'t book an appointment in the past.',
    'Appointment.InvalidInterval': 'The time must be in 5-minute steps.',
    'Appointment.TooLong': 'At this time you can book up to {{max}} minutes.',
    'Appointment.NoSlot': 'The selected time isn\'t available or runs past the end of the shift.',
    'Appointment.SmallGap': 'This choice leaves too small a gap in the schedule (less than 15 minutes).',
    'Appointment.CannotCancel': 'An appointment can\'t be cancelled less than 24 hours before it starts.',
    'Appointment.LateNightCutoff': 'Booking for tomorrow closes at 11:00 PM. Please contact the clinic directly.',
    'Appointment.InvalidDuration': 'The appointment must be at least 5 minutes long, in 5-minute steps.',
    'Appointment.SlotTaken': 'This time was just taken by someone else.',
    'Appointment.NotFound': 'The appointment was not found.',
    'Appointment.WeekendNotAllowed': 'Appointments can\'t be booked on Friday or Saturday.',
    'Appointment.InvalidStartTime': 'The start time format is invalid.',
    'Auth.UserAlreadyExists': 'A user with this email already exists.',
    'Auth.InvalidCredentials': 'Incorrect email or password.',
    'Auth.Unauthorized': 'You don\'t have permission to do this.',
    'Auth.UserNotFound': 'The user was not found.',
    'Auth.InvalidGoogleToken': 'Google sign-in failed.',
    'Auth.GoogleAccountNotFound': 'No account was found with this email address. Please sign up using the registration form.',
    'Auth.PhoneNotApproved': 'This phone number isn\'t approved for registration. Please ask the clinic to add it.',
    'Auth.PhoneAlreadyRegistered': 'This phone number is already registered. Please log in with your email and password.',
    'SwapOffer.NotFound': 'The offer was not found.',
    'SwapOffer.AlreadyOffered': 'This appointment is already offered for transfer.',
    'SwapOffer.NotYourOffer': 'You don\'t have permission to cancel this offer.',
    'SwapOffer.OfferNotActive': 'This offer is no longer active.',
    'SwapOffer.CannotAcceptOwn': 'You can\'t take an appointment you offered yourself.',
    'SwapOffer.AppointmentExpired': 'The appointment time has passed and it can\'t be transferred.',
    'SwapOffer.NotWithin24Hours': 'Only appointments within the next 24 hours can be offered for transfer.',
    'SwapOffer.AppointmentNotFound': 'The appointment was not found.',
    'SwapOffer.NotYourAppointment': 'This appointment isn\'t yours.',
    'SwapOffer.AppointmentCancelled': 'The appointment was cancelled and is no longer available for transfer.',
    'SwapOffer.InvalidTargetClient': 'An appointment can only be transferred to a client.',
    'SwapOffer.SameClient': 'The appointment already belongs to this client.',
    'SwapOffer.TargetClientNotFound': 'The target client was not found.',
    'WorkShift.NotFound': 'The shift was not found.',
    'WorkShift.Overlap': 'There is already a shift during part of the selected time.',
    'WorkShift.InvalidTime': 'The end time must be after the start time.',
    'WorkShift.WeekendNotAllowed': 'Shifts can\'t be added on Friday or Saturday.',
    'Server.Error': 'A server error occurred. Please try again later.',
    'RateLimit': 'Too many requests. Please try again in a moment.'
  }
};
