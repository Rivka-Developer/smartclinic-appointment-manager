// src/app/core/i18n/date-display.service.ts
// ─────────────────────────────────────────────────────────────────────────────
// תצוגת תאריך כפולה: תאריך ראשי (גדול) ותאריך משני (קטן).
//
//   עברית:   ראשי = התאריך העברי ("ז' טבת"),  משני = הלועזי ("27/12")
//   אנגלית:  ראשי = הלועזי ("Dec 27"),        משני = העברי בתעתיק ("7 Tevet")
//
// התבניות משתמשות במחלקות .date-main / .date-sub ולא במחלקות לפי סוג לוח,
// כך שההיפוך בין השפות קורה כאן במקום אחד.
// ─────────────────────────────────────────────────────────────────────────────

import { Injectable, inject } from '@angular/core';
import { HebrewCalendarService } from '../services/hebrew-calendar.service';
import { I18nService } from './i18n.service';

type DateInput = Date | string;

/** חודש להצגה בלוח החודשי: חודש עברי בעברית, חודש לועזי באנגלית */
export interface DisplayMonth { start: Date; end: Date; title: string; }

@Injectable({ providedIn: 'root' })
export class DateDisplayService {
  private readonly i18n = inject(I18nService);
  private readonly hebrewCalendar = inject(HebrewCalendarService);

  /** תאריך עברי בתעתיק לאנגלית: "7 Tevet" */
  private readonly hebrewEnFmt = new Intl.DateTimeFormat('en-u-ca-hebrew', { day: 'numeric', month: 'long' });
  /** תאריך לועזי קצר באנגלית: "Dec 27" */
  private readonly gregorianEnFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
  /** חודש ושנה לועזיים באנגלית: "December 2026" */
  private readonly monthYearEnFmt = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' });
  /** חודש ושנה עבריים בתעתיק: "Tevet 5787" */
  private readonly hebrewMonthYearEnFmt = new Intl.DateTimeFormat('en-u-ca-hebrew', { month: 'long', year: 'numeric' });
  /** תאריך לועזי מלא באנגלית: "Dec 27, 2026" */
  private readonly gregorianFullEnFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

  /** התאריך הבולט – עברי בעברית, לועזי באנגלית */
  primary(value: DateInput): string {
    const d = toDate(value);
    return this.i18n.isRtl() ? this.hebrewCalendar.formatDate(d) : this.gregorianEnFmt.format(d);
  }

  /** התאריך הקטן שמתחת – לועזי בעברית, עברי בתעתיק באנגלית */
  secondary(value: DateInput): string {
    const d = toDate(value);
    return this.i18n.isRtl() ? `${d.getDate()}/${d.getMonth() + 1}` : this.hebrewEnFmt.format(d);
  }

  /** תאריך ראשי מלא, לדיאלוגים: עברי בעברית, "Dec 27, 2026" באנגלית */
  primaryFull(value: DateInput): string {
    const d = toDate(value);
    return this.i18n.isRtl() ? this.hebrewCalendar.formatDate(d) : this.gregorianFullEnFmt.format(d);
  }

  /** תאריך משני מלא, לדיאלוגים: "27/12/2026" בעברית, העברי בתעתיק באנגלית */
  secondaryFull(value: DateInput): string {
    const d = toDate(value);
    return this.i18n.isRtl() ? `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}` : this.hebrewEnFmt.format(d);
  }

  /**
   * זוג תאריכים ארוך, למסכי הצלחה ופרטי תור:
   * עברית – ראשי "ז' טבת", משני "יום ראשון, 27 בדצמבר 2026".
   * אנגלית – ראשי "Sunday, December 27, 2026", משני "7 Tevet".
   */
  primaryLong(value: DateInput): string {
    return this.i18n.isRtl() ? this.hebrew(value) : this.gregorianLong(value);
  }

  secondaryLong(value: DateInput): string {
    return this.i18n.isRtl() ? this.gregorianLong(value) : this.hebrew(value);
  }

  /** לועזי מלא עם שם היום, בשפה הנוכחית */
  gregorianLong(value: DateInput): string {
    return this.gregorian(value, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }

  /** תאריך לועזי בשפה הנוכחית, לפי אפשרויות Intl (למשל שם יום מלא) */
  gregorian(value: DateInput, options: Intl.DateTimeFormatOptions): string {
    return toDate(value).toLocaleDateString(this.i18n.locale(), options);
  }

  /** שם היום בשפה הנוכחית: "ראשון" / "Sunday" (או קצר: "א׳" / "Sun") */
  weekday(value: DateInput, style: 'long' | 'short' = 'long'): string {
    return this.gregorian(value, { weekday: style });
  }

  /**
   * החודש שהתאריך נמצא בו, לפי הלוח הראשי של השפה:
   * עברית – החודש העברי ("טבת תשפ"ז"), אנגלית – החודש הלועזי ("December 2026").
   */
  monthOf(date: Date): DisplayMonth {
    if (this.i18n.isRtl()) return this.hebrewCalendar.monthOf(date);
    const start = new Date(date.getFullYear(), date.getMonth(), 1);
    const end = new Date(date.getFullYear(), date.getMonth() + 1, 0);
    return { start, end, title: this.monthYearEnFmt.format(start) };
  }

  /**
   * שורת המשנה מתחת לכותרת החודש: החודשים של הלוח השני שהחודש חל בהם.
   * עברית: "דצמבר 2026 – ינואר 2027". אנגלית: "Kislev – Tevet 5787".
   */
  monthSubtitle(month: DisplayMonth): string {
    const { start, end } = month;
    if (this.i18n.isRtl()) {
      const sameYear = start.getFullYear() === end.getFullYear();
      const from = start.toLocaleDateString('he-IL', sameYear ? { month: 'long' } : { month: 'long', year: 'numeric' });
      const to = end.toLocaleDateString('he-IL', { month: 'long', year: 'numeric' });
      return start.getMonth() === end.getMonth() ? to : `${from} – ${to}`;
    }
    const fromParts = this.hebrewMonthYearEnFmt.formatToParts(start);
    const toParts = this.hebrewMonthYearEnFmt.formatToParts(end);
    const part = (parts: Intl.DateTimeFormatPart[], type: string) => parts.find(p => p.type === type)?.value ?? '';
    const [fromMonth, fromYear] = [part(fromParts, 'month'), part(fromParts, 'year')];
    const [toMonth, toYear] = [part(toParts, 'month'), part(toParts, 'year')];
    if (fromMonth === toMonth) return `${toMonth} ${toYear}`;
    return fromYear === toYear ? `${fromMonth} – ${toMonth} ${toYear}` : `${fromMonth} ${fromYear} – ${toMonth} ${toYear}`;
  }

  /**
   * התוויות של תא בלוח החודשי: main גדול, sub קטן.
   * עברית: האות העברית ("ז'") ומתחתיה היום הלועזי (ב-1 לחודש: "1/1").
   * אנגלית: היום הלועזי ומתחתיו היום העברי (ב-1 לחודש העברי: שם החודש).
   */
  dayCell(d: Date): { main: string; sub: string } {
    if (this.i18n.isRtl()) {
      return {
        main: this.hebrewCalendar.formatDate(d).split(' ')[0],
        sub: d.getDate() === 1 ? `1/${d.getMonth() + 1}` : String(d.getDate())
      };
    }
    const parts = this.hebrewEnFmt.formatToParts(d);
    const day = parts.find(p => p.type === 'day')?.value ?? '';
    const month = parts.find(p => p.type === 'month')?.value ?? '';
    return { main: String(d.getDate()), sub: day === '1' ? month : day };
  }

  /** התאריך העברי בשפה הנוכחית ("ז' טבת" / "7 Tevet") */
  hebrew(value: DateInput): string {
    const d = toDate(value);
    return this.i18n.isRtl() ? this.hebrewCalendar.formatDate(d) : this.hebrewEnFmt.format(d);
  }
}

function toDate(value: DateInput): Date {
  return typeof value === 'string' ? new Date(value) : value;
}
