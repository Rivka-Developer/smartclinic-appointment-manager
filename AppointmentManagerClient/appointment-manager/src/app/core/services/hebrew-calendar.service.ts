// src/app/core/services/hebrew-calendar.service.ts
// ─────────────────────────────────────────────────────────────────────────────
// שירות לוח שנה עברי.
//
// מספק שתי יכולות עיקריות:
//   1. formatDate() – המרת תאריך לועזי לפורמט עברי יפה:
//      "ט"ו שבט" במקום "15 Shevat"
//   2. getDayHolidays() / getWeekHolidays() – זיהוי חגים ומועדים
//      לפי תאריך עברי ותצוגתם בממשק
//
// הממשה מבוססת על ה-Intl.DateTimeFormat API המובנה בדפדפן,
// שתומך בלוח שנה עברי (ca-hebrew).
// ─────────────────────────────────────────────────────────────────────────────

import { Injectable, inject } from '@angular/core';
import { I18nService } from '../i18n/i18n.service';
import { Dictionary } from '../i18n/he';

/** מפתח של חג במילון (holidays) */
type HolidayKey = keyof Dictionary['holidays'];

@Injectable({ providedIn: 'root' })
export class HebrewCalendarService {
  private readonly i18n = inject(I18nService);

  /**
   * מעצב לתצוגה בעברית עם לוח שנה עברי.
   * מחזיר שם יום החודש ושם החודש בעברית.
   * דוגמה: "15 שבט"
   */
  private readonly displayFmt = new Intl.DateTimeFormat('he-IL-u-ca-hebrew', {
    day: 'numeric',    // יום בחודש (מספר)
    month: 'long',     // שם חודש מלא
  });

  /**
   * מעצב באנגלית עם לוח שנה עברי.
   * משמש לזיהוי חגים – שמות החודשים מגיעים ב-ASCII אנגלי
   * שקל יותר להשוות עם switch/if.
   * דוגמה: "15 Shevat"
   */
  private readonly engFmt = new Intl.DateTimeFormat('en-u-ca-hebrew', {
    day: 'numeric',
    month: 'long',
  });

  /**
   * ממיר מספר יום חודש (1–30) לאות/אותיות עבריות עם גרש/גרשיים.
   * דוגמאות: 1→"א'", 10→"י'", 15→"ט\"ו", 22→"כ\"ב"
   *
   * חריגים מיוחדים: 15 ו-16 – 
   *
   * @param n – מספר יום החודש (1–30)
   * @returns ייצוג עברי כולל גרש/גרשיים
   */
  private toHebrewLetters(n: number): string {
    const ones = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט']; // 1–9
    const tens = ['', 'י', 'כ', 'ל'];                                   // 10, 20, 30

    // חריגים: 15 ו-16 אסורים בכתיב רגיל 
    if (n === 15) return 'ט"ו';
    if (n === 16) return 'ט"ז';

    // עשרות בלבד (10, 20, 30): אות + גרש
    if (n % 10 === 0) return tens[n / 10] + "'";

    // אחדות בלבד (1–9): אות + גרש
    if (n < 10) return ones[n] + "'";

    // שני ספרות: אות עשרות + גרשיים + אות אחדות
    return tens[Math.floor(n / 10)] + '"' + ones[n % 10];
  }

  /**
   * מעצב תאריך לועזי לפורמט עברי יפה.
   * דוגמה: 2025-01-15 → "ט\"ז שבט"
   *
   * משתמש ב-formatToParts() כדי לפרק את הפלט לחלקים
   * ולהמיר את המספר הדיגיטלי לאותיות עבריות.
   *
   * @param date – תאריך לועזי
   * @returns מחרוזת בעברית כגון "ט\"ז שבט"
   */
  /**
   * החודש העברי שהתאריך נמצא בו: היום הראשון, היום האחרון ושם להצגה.
   * דוגמה: 23/12/2026 → { start: 11/12/2026, end: 8/1/2027, title: 'טבת תשפ"ז' }
   *
   * חודש עברי הוא תמיד בן 29 או 30 ימים, ולכן מספיק לבדוק אם היום ה-30 הוא כבר א' בחודש הבא.
   */
  monthOf(date: Date): { start: Date; end: Date; title: string } {
    const day = this.hebrewDayOfMonth(date);
    const start = new Date(date.getFullYear(), date.getMonth(), date.getDate() - (day - 1));
    const day30 = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 29);
    const length = this.hebrewDayOfMonth(day30) === 1 ? 29 : 30;
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + length - 1);

    const parts = this.monthYearFmt.formatToParts(start);
    const monthName = parts.find(p => p.type === 'month')?.value ?? '';
    const year = parseInt(parts.find(p => p.type === 'year')?.value ?? '0', 10);
    return { start, end, title: `${monthName} ${this.yearLetters(year)}` };
  }

  /** שם חודש ושנה בלוח העברי (השנה מגיעה כמספר, למשל 5787) */
  private readonly monthYearFmt = new Intl.DateTimeFormat('he-IL-u-ca-hebrew', { month: 'long', year: 'numeric' });

  /** היום בחודש העברי (1–30) */
  private hebrewDayOfMonth(date: Date): number {
    const dayRaw = this.engFmt.formatToParts(date).find(p => p.type === 'day')?.value ?? '1';
    return parseInt(dayRaw, 10);
  }

  /**
   * שנה עברית באותיות, בלי האלפים: 5787 → 'תשפ"ז'.
   * ט"ו וט"ז נכתבות כמו בתאריכים (ולא י"ה / י"ו).
   */
  private yearLetters(year: number): string {
    let n = year % 1000;
    let letters = '';
    for (const [value, letter] of [[400, 'ת'], [300, 'ש'], [200, 'ר'], [100, 'ק']] as const) {
      while (n >= value) { letters += letter; n -= value; }
    }
    const tens = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'];
    const ones = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];
    if (n === 15) letters += 'טו';
    else if (n === 16) letters += 'טז';
    else letters += tens[Math.floor(n / 10)] + ones[n % 10];

    return letters.length > 1
      ? `${letters.slice(0, -1)}"${letters.slice(-1)}`
      : `${letters}'`;
  }

  formatDateStr(isoStr: string): string {
    return this.formatDate(new Date(isoStr));
  }

  formatDate(date: Date): string {
    try {
      // formatToParts מחזיר מערך של {type, value}
      // לדוגמה: [{type:'day',value:'15'}, {type:'literal',value:' '}, {type:'month',value:'שבט'}]
      const parts = this.displayFmt.formatToParts(date);
      const dayRaw    = parts.find(p => p.type === 'day')?.value   ?? '1';
      const monthName = parts.find(p => p.type === 'month')?.value ?? '';
      // ממירים את המספר לאותיות עבריות ומצרפים את שם החודש
      return `${this.toHebrewLetters(parseInt(dayRaw, 10))} ${monthName}`;
    } catch {
      // fallback: אם משהו נכשל, נשתמש בפורמט הרגיל
      return this.displayFmt.format(date);
    }
  }

  /**
   * בודק אילו חגים/מועדים חלים בכל יום של שבוע נתון.
   *
   * @param weekStart – ראשון בשבוע
   * @param weekEnd   – שבת בשבוע
   * @returns Map מ-date.toDateString() לרשימת שמות החגים באותו יום
   */
  getWeekHolidays(weekStart: Date, weekEnd: Date): Map<string, string[]> {
    const map = new Map<string, string[]>();
    const d = new Date(weekStart); // עותק כדי לא לשנות את הפרמטר

    // עוברים יום אחרי יום מתחילת השבוע לסופו
    while (d <= weekEnd) {
      const holidays = this.getDayHolidays(d);
      if (holidays.length > 0) {
        // מוסיפים ל-map רק ימים שיש בהם חגים
        map.set(d.toDateString(), holidays);
      }
      d.setDate(d.getDate() + 1); // יום הבא
    }
    return map;
  }

  /**
   * מחזיר רשימת חגים/מועדים הנופלים בתאריך נתון.
   *
   * @param date – תאריך לועזי
   * @returns מערך שמות חגים בעברית (ריק אם אין חגים)
   */
  getDayHolidays(date: Date): string[] {
    try {
      // שולפים את החודש והיום בלוח השנה העברי (בפורמט אנגלי)
      const parts     = this.engFmt.formatToParts(date);
      const monthRaw  = parts.find(p => p.type === 'month')?.value ?? '';
      const dayRaw    = parts.find(p => p.type === 'day')?.value   ?? '0';
      const day       = parseInt(dayRaw, 10);             // יום כמספר שלם
      const month     = monthRaw.toLowerCase().trim();    // חודש באותיות קטנות לנוחות השוואה

      if (!day || !month) return []; // נתונים חסרים – אין חגים
      const names = this.i18n.t().holidays;
      return this.lookup(month, day).map(key => names[key]); // שמות החגים בשפה הנוכחית
    } catch {
      return []; // שגיאה – מחזירים רשימה ריקה
    }
  }

  /**
   * טבלת חגים ומועדים לפי חודש עברי ויום.
   * מחזיר רשימת שמות חגים בעברית לפי החודש והיום.
   *
   * @param month – שם החודש העברי באנגלית קטנות (למשל "tishri", "nisan")
   * @param day   – יום החודש (1–30)
   * @returns מערך שמות חגים בעברית
   */
  private lookup(month: string, day: number): HolidayKey[] {
    const h: HolidayKey[] = []; // רשימת החגים שנמצאו

    // ── תשרי (החודש הראשון של השנה האזרחית) ──
    if (month.startsWith('tishri') || month.startsWith('tishrei')) {
      if (day === 1 || day === 2)              h.push('roshHashanah');
      else if (day === 3)                      h.push('tzomGedaliah');
      else if (day === 10)                     h.push('yomKippur');
      else if (day === 15)                     h.push('sukkot');
      else if (day >= 16 && day <= 20)         h.push('cholHamoedSukkot');
      else if (day === 21)                     h.push('hoshanaRabbah');
      else if (day === 22)                     h.push('sheminiAtzeret');
    }

    // ── כסלו – חנוכה מתחילה ב-כ"ה ──
    else if (month.startsWith('kislev')) {
      if (day >= 25) h.push('hanukkah'); // כ"ה כסלו עד סוף החודש
    }

    // ── טבת – חנוכה ממשיכה + צום עשרה בטבת ──
    else if (month.startsWith('tevet')) {
      if (day <= 3)        h.push('hanukkah');       // ב'-ד' טבת (המשך חנוכה)
      else if (day === 10) h.push('asaraBeTevet');   // צום
    }

    // ── שבט ──
    else if (month.startsWith('shevat') || month.startsWith('shvat')) {
      if (day === 15) h.push('tuBishvat'); // ראש השנה לאילנות
    }

    // ── אדר ב' (שנה מעוברת) – פורים חל בו ──
    // בדיקת 'ii' או '2' בשם מזהה שנה מעוברת
    else if (month.includes('ii') || month.includes('2')) {
      if (day === 13)      h.push('taanitEsther');
      else if (day === 14) h.push('purim');
      else if (day === 15) h.push('shushanPurim');
    }

    // ── אדר (שנה רגילה) – לא אדר א' ──
    else if (month.startsWith('adar')) {
      if (!month.includes('i')) { // "adar" בלבד (לא "adari" = אדר א')
        if (day === 13)      h.push('taanitEsther');
        else if (day === 14) h.push('purim');
        else if (day === 15) h.push('shushanPurim');
      }
    }

    // ── ניסן – פסח ויום השואה ──
    else if (month.startsWith('nisan')) {
      if (day === 15)                  h.push('pesach');
      else if (day >= 16 && day <= 20) h.push('cholHamoedPesach');
      else if (day === 21)             h.push('shviiShelPesach');
      else if (day === 27)             h.push('yomHashoah');
    }

    // ── אייר – יום זיכרון, יום העצמאות, ל"ג בעומר, יום ירושלים ──
    else if (month.startsWith('iyar')) {
      if (day === 4)       h.push('yomHazikaron');
      else if (day === 5)  h.push('yomHaatzmaut');
      else if (day === 18) h.push('lagBaomer');
      else if (day === 28) h.push('yomYerushalayim');
    }

    // ── סיון – שבועות ──
    else if (month.startsWith('sivan')) {
      if (day === 6) h.push('shavuot'); // חג מתן תורה
    }

    // ── תמוז – צום יז בתמוז ──
    else if (month.startsWith('tamuz') || month.startsWith('tammuz')) {
      if (day === 17) h.push('shivaAsarBeTammuz'); // צום
    }

    // ── אב – תשעה באב וטו באב ──
    else if (month === 'av' || month.startsWith('av ')) {
      if (day === 9)       h.push('tishaBeAv'); // צום (חורבן בית המקדש)
      else if (day === 15) h.push('tuBeAv');  // חג האהבה הישראלי
    }

    return h; // רשימת החגים שנמצאו (ריקה אם אין)
  }
}
