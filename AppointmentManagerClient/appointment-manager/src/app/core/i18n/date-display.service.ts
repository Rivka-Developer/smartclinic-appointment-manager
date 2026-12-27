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

@Injectable({ providedIn: 'root' })
export class DateDisplayService {
  private readonly i18n = inject(I18nService);
  private readonly hebrewCalendar = inject(HebrewCalendarService);

  /** תאריך עברי בתעתיק לאנגלית: "7 Tevet" */
  private readonly hebrewEnFmt = new Intl.DateTimeFormat('en-u-ca-hebrew', { day: 'numeric', month: 'long' });
  /** תאריך לועזי קצר באנגלית: "Dec 27" */
  private readonly gregorianEnFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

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

  /** התאריך העברי בשפה הנוכחית ("ז' טבת" / "7 Tevet") */
  hebrew(value: DateInput): string {
    const d = toDate(value);
    return this.i18n.isRtl() ? this.hebrewCalendar.formatDate(d) : this.hebrewEnFmt.format(d);
  }
}

function toDate(value: DateInput): Date {
  return typeof value === 'string' ? new Date(value) : value;
}
