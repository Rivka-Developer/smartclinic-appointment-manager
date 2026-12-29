// src/app/core/utils/calendar-export.ts
// הוספת תור ליומן אישי – הכול נבנה בדפדפן, בלי פנייה לשרת (חוסך השכמות של ה-DB).
//
//   - googleCalendarUrl – קישור שפותח את Google Calendar עם אירוע ממולא.
//                          אותו מבנה כמו CalendarLinks.cs בשרת (הכפתור במייל האישור).
//   - buildIcs / downloadIcs – קובץ .ics ל-Outlook, ליומן של אפל ולכל יומן אחר.
//
// זמני התורים מגיעים מהשרת כשעון קיר בישראל בלי אזור זמן ("2026-12-27T10:30:00").
// לכן לא עוברים דרך Date של הדפדפן (שהיה ממיר לפי אזור הזמן של המחשב),
// אלא שולחים את השעה כמו שהיא יחד עם אזור הזמן Asia/Jerusalem.

export const CLINIC_TIME_ZONE = 'Asia/Jerusalem';

export interface CalendarEvent {
  /** כותרת האירוע ביומן */
  title: string;
  /** שעת התחלה, שעון קיר בישראל: "YYYY-MM-DDTHH:mm[:ss]" */
  start: string;
  durationMinutes: number;
  /** מזהה יציב (מזהה התור), כדי שהורדה חוזרת תעדכן את אותו אירוע ולא תכפיל */
  uid?: string;
}

/** מפרק "YYYY-MM-DDTHH:mm[:ss]" לרכיבים, בלי המרת אזור זמן. */
function parseWallClock(value: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(value);
  if (!m) throw new Error(`Invalid appointment time: ${value}`);
  // Date.UTC משמש כאן רק כ"מחשבון" לתאריכים – הערך לא מייצג רגע אמיתי ב-UTC
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)));
}

const pad = (n: number) => String(n).padStart(2, '0');

/** פורמט משותף ל-Google ול-ics: 20261227T103000 */
function stamp(d: Date): string {
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`
       + `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`;
}

function range(ev: CalendarEvent): { start: string; end: string } {
  const start = parseWallClock(ev.start);
  const end = new Date(start.getTime() + ev.durationMinutes * 60_000);
  return { start: stamp(start), end: stamp(end) };
}

/** קישור "הוספה ל-Google Calendar" (נפתח בלשונית חדשה, הלקוחה לוחצת "שמירה"). */
export function googleCalendarUrl(ev: CalendarEvent): string {
  const { start, end } = range(ev);
  return 'https://calendar.google.com/calendar/render?action=TEMPLATE'
       + `&text=${encodeURIComponent(ev.title)}`
       + `&dates=${start}/${end}`
       + `&ctz=${encodeURIComponent(CLINIC_TIME_ZONE)}`;
}

/** תווים מיוחדים בטקסט של ics (RFC 5545 §3.3.11) */
function escapeText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/**
 * הגדרת אזור הזמן של ישראל, כדי ש-Outlook יציג את השעה הנכונה גם במחשב שמכוון לאזור זמן אחר.
 * שעון קיץ: מיום שישי שלפני יום ראשון האחרון של מרץ, 02:00; חזרה לחורף: ביום ראשון האחרון של אוקטובר, 02:00.
 */
const VTIMEZONE = [
  'BEGIN:VTIMEZONE',
  `TZID:${CLINIC_TIME_ZONE}`,
  'BEGIN:STANDARD',
  'DTSTART:19701025T020000',
  'TZOFFSETFROM:+0300',
  'TZOFFSETTO:+0200',
  'TZNAME:IST',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'END:STANDARD',
  'BEGIN:DAYLIGHT',
  'DTSTART:19700327T020000',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0300',
  'TZNAME:IDT',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=FR;BYMONTHDAY=23,24,25,26,27,28,29',
  'END:DAYLIGHT',
  'END:VTIMEZONE'
];

/** תוכן קובץ .ics עם אירוע אחד. */
export function buildIcs(ev: CalendarEvent, now: Date = new Date()): string {
  const { start, end } = range(ev);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SmartClinic//Appointments//HE',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...VTIMEZONE,
    'BEGIN:VEVENT',
    `UID:${ev.uid ?? `${start}-${ev.durationMinutes}`}@smartclinic`,
    `DTSTAMP:${now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`,
    `DTSTART;TZID=${CLINIC_TIME_ZONE}:${start}`,
    `DTEND;TZID=${CLINIC_TIME_ZONE}:${end}`,
    `SUMMARY:${escapeText(ev.title)}`,
    'END:VEVENT',
    'END:VCALENDAR'
  ];
  // ics דורש סיום שורה CRLF
  return lines.join('\r\n') + '\r\n';
}

/** מוריד את קובץ ה-.ics. בלחיצה עליו הוא נפתח ביומן שמוגדר במחשב (בדרך כלל Outlook). */
export function downloadIcs(ev: CalendarEvent): void {
  const blob = new Blob([buildIcs(ev)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `appointment-${ev.start.substring(0, 10)}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // נותנים לדפדפן להתחיל את ההורדה לפני שמשחררים את הקישור
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
