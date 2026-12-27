// src/app/shared/components/month-picker/month-picker.component.ts
// ─────────────────────────────────────────────────────────────────────────────
// לוח חודש עברי קטן לצד הלוח השבועי – בקביעת תור (מקום פנוי) וביומן המנהלת (עומס).
//
// כל יום מסומן לפי המקום שיש בו למשך שהלקוחה בחרה (נקודה ירוקה / כתומה,
// קו חוצה כשאין מקום), התורים שלה מסומנים בפס כחול, והשבוע שמוצג בלוח השבועי
// מודגש. לחיצה על יום פולטת dayPicked, וההורה מקפיץ את הלוח השבועי לשבוע שלו.
//
// מצב "עומס" (mode = 'load', ביומן המנהלת): מתחת לכל יום פס קטן שמראה כמה מהמשמרת תפוס
// (פס אפור ריק = יש משמרת ואין תורים, כתום = כמעט מלא),
// ויום עבודה בלי משמרת מסומן במסגרת מקווקוות – כדי לראות איפה עוד לא נפתחו משמרות.
//
// הרכיב מציג בלבד: את הנתונים (סיכום הימים) ואת החודש המוצג מנהל ההורה.
// ─────────────────────────────────────────────────────────────────────────────

import { Component, ChangeDetectionStrategy, computed, inject, input, output } from '@angular/core';
import { DateDisplayService } from '../../../core/i18n/date-display.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { Dictionary } from '../../../core/i18n/he';
import { DayAvailability, DayLoad } from '../../../core/models';
import { toLocalDateStr } from '../../../core/utils/calendar.utils';

/** מכאן ומעלה שעות פנויות ביום נחשב "הרבה מקום" */
const MANY_FREE = 6;

type Level = 'many' | 'few' | 'none' | 'off' | 'unknown';
/** עומס: l0 = ריק, l1 = עד שליש, l2 = עד שני שלישים, l3 = יותר; noshift = יום עבודה בלי משמרת */
type LoadLevel = 'l0' | 'l1' | 'l2' | 'l3' | 'noshift' | '';

interface MonthCell {
  key: string;
  date: Date;
  inMonth: boolean;
  label: string;
  /** התווית הקטנה: בעברית היום הלועזי (ב-1 לחודש "1/1"), באנגלית היום העברי */
  sub: string;
  level: Level;
  loadLevel: LoadLevel;
  /** אחוז התפוסה מהמשמרת, 0–100 (מצב עומס) */
  fill: number;
  mine: boolean;
  inWeek: boolean;
  selected: boolean;
  today: boolean;
  disabled: boolean;
  aria: string;
}

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const sundayOf = (d: Date) => addDays(d, -d.getDay());
const sameDay = (a: Date | null, b: Date | null) => !!a && !!b && a.toDateString() === b.toDateString();

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-month-picker',
  standalone: true,
  templateUrl: './month-picker.component.html',
  styleUrls: ['./month-picker.component.css']
})
export class MonthPickerComponent {
  private dates = inject(DateDisplayService);
  private i18n = inject(I18nService);
  readonly t = this.i18n.t;

  /** תאריך כלשהו בחודש המוצג */
  readonly anchor       = input.required<Date>();
  /** availability = מקום פנוי לקביעת תור; load = עומס ביומן המנהלת */
  readonly mode         = input<'availability' | 'load'>('availability');
  /** מצב עומס: סיכום הימים לפי "YYYY-MM-DD" */
  readonly loads        = input<ReadonlyMap<string, DayLoad>>(new Map());
  /** היום הראשון שאפשר ללחוץ עליו (ברירת מחדל: יום ראשון של השבוע הנוכחי) */
  readonly minDate      = input<Date | null>(null);
  /** סיכום הימים, לפי מפתח "YYYY-MM-DD" (ריק בזמן טעינה) */
  readonly days         = input<ReadonlyMap<string, DayAvailability>>(new Map());
  /** יום ראשון של השבוע שמוצג בלוח השבועי */
  readonly weekStart    = input<Date | null>(null);
  readonly selectedDate = input<Date | null>(null);
  /** ימים שיש בהם תור של הלקוחה ("YYYY-MM-DD") */
  readonly mineDates    = input<ReadonlySet<string>>(new Set());
  /** התווית של "התור שלי" במקרא. undefined = ברירת המחדל, null = לא מציגים אותה (למשל מנהלת לפני שבחרה לקוחה) */
  readonly mineLegend   = input<string | null | undefined>(undefined);
  /** היום האחרון שאפשר להגיע אליו בלוח השבועי */
  readonly maxDate      = input.required<Date>();
  readonly canPrev      = input(false);
  readonly canNext      = input(false);
  readonly loading      = input(false);
  /** טעינת החודש נכשלה: מציגים הודעה במקום לוח בלי נקודות */
  readonly failed       = input(false);

  readonly dayPicked = output<Date>();
  readonly prevMonth = output<void>();
  readonly nextMonth = output<void>();

  readonly dayNames = this.t().common.dayNamesShort;
  readonly mineLegendText = computed(() => this.mineLegend() === undefined ? this.t().monthPicker.mine : this.mineLegend());

  private readonly month = computed(() => this.dates.monthOf(this.anchor()));
  readonly title = computed(() => this.month().title);
  /** החודשים של הלוח השני שהחודש חל בהם */
  readonly subtitle = computed(() => this.dates.monthSubtitle(this.month()));

  /** החודשים הלועזיים שהחודש העברי חל בהם, למשל "דצמבר 2026 – ינואר 2027" */
  readonly gregorianRange = computed(() => {
    const { start, end } = this.month();
    const sameYear = start.getFullYear() === end.getFullYear();
    const from = start.toLocaleDateString('he-IL', sameYear ? { month: 'long' } : { month: 'long', year: 'numeric' });
    const to = end.toLocaleDateString('he-IL', { month: 'long', year: 'numeric' });
    return start.getMonth() === end.getMonth() ? to : `${from} – ${to}`;
  });

  readonly cells = computed<MonthCell[]>(() => {
    const { start, end } = this.month();
    const days = this.days();
    const mineDates = this.mineDates();
    const week = this.weekStart();
    const selected = this.selectedDate();
    const maxDate = this.maxDate();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const minDate = this.minDate() ?? sundayOf(today);
    const isLoad = this.mode() === 'load';
    const loads = this.loads();

    const cells: MonthCell[] = [];
    const last = addDays(sundayOf(end), 6);
    for (let d = sundayOf(start); d <= last; d = addDays(d, 1)) {
      const key = toLocalDateStr(d);
      const inMonth = d >= start && d <= end;
      const isWeekend = d.getDay() >= 5;
      const beyond = d > maxDate;
      const level = beyond ? 'off' : this.levelOf(days.get(key));
      const mine = !isLoad && mineDates.has(key);
      const hebrew = this.dates.hebrew(d);
      const labels = this.dates.dayCell(d);
      const load = isLoad ? loads.get(key) : undefined;
      const loadLevel = isLoad && !isWeekend ? loadLevelOf(load, d < today) : '';

      cells.push({
        key,
        date: d,
        inMonth,
        label: labels.main,
        sub: labels.sub,
        level: isLoad ? 'off' : level,
        loadLevel,
        fill: load && load.shiftMinutes > 0 ? Math.round(Math.min(1, load.bookedMinutes / load.shiftMinutes) * 100) : 0,
        mine,
        inWeek: !!week && sameDay(sundayOf(d), week),
        selected: sameDay(d, selected),
        today: sameDay(d, today),
        disabled: !inMonth || isWeekend || beyond || d < minDate,
        aria: isLoad ? loadAria(this.t(), d, hebrew, load) : this.ariaOf(d, hebrew, level, days.get(key), mine)
      });
    }
    return cells;
  });

  pick(cell: MonthCell): void {
    if (!cell.disabled) this.dayPicked.emit(cell.date);
  }

  private levelOf(day: DayAvailability | undefined): Level {
    if (!day) return 'unknown';
    switch (day.status) {
      case 'Open': return day.freeCount >= MANY_FREE ? 'many' : 'few';
      case 'Full': return 'none';
      default:     return 'off'; // עבר, סופ"ש, רישום סגור, אין משמרות
    }
  }

  private ariaOf(d: Date, hebrew: string, level: Level, day: DayAvailability | undefined, mine: boolean): string {
    const t = this.t().monthPicker;
    const parts = [dayAria(this.t(), d, hebrew)];
    if (level === 'many' || level === 'few')
      parts.push(day!.freeCount === 1 ? t.freeOne : this.i18n.format(t.freeMany, { count: day!.freeCount }));
    else if (level === 'none') parts.push(t.noRoom);
    if (mine) parts.push(t.hasAppointment);
    return parts.join(', ');
  }
}

/** רמת העומס של יום: החלק התפוס מתוך דקות המשמרת. יום עבר בלי משמרת – ריק ולא "חסרה משמרת" */
function loadLevelOf(load: DayLoad | undefined, isPast: boolean): LoadLevel {
  if (!load) return '';
  if (load.shiftMinutes === 0) return isPast ? '' : 'noshift';
  const ratio = load.bookedMinutes / load.shiftMinutes;
  if (ratio === 0) return 'l0';
  if (ratio <= 1 / 3) return 'l1';
  if (ratio <= 2 / 3) return 'l2';
  return 'l3';
}

/** תחילת התיאור לקורא מסך: היום, התאריך העברי והלועזי */
function dayAria(dict: Dictionary, d: Date, hebrew: string): string {
  return fill(dict.monthPicker.ariaDay, {
    day: dict.common.dayNames[d.getDay()],
    hebrew,
    gregorian: `${d.getDate()}/${d.getMonth() + 1}`
  });
}

function loadAria(dict: Dictionary, d: Date, hebrew: string, load: DayLoad | undefined): string {
  const t = dict.monthPicker;
  const parts = [dayAria(dict, d, hebrew)];
  if (load) {
    if (load.shiftMinutes === 0) parts.push(t.noShift);
    else parts.push(
      load.appointmentCount === 1 ? t.apptOne : fill(t.apptMany, { count: load.appointmentCount }),
      fill(t.booked, { percent: Math.round(Math.min(1, load.bookedMinutes / load.shiftMinutes) * 100) }));
  }
  return parts.join(', ');
}

/** ממלא {{ערכים}} בטקסט (כמו I18nService.format, לפונקציות שמחוץ לקומפוננטה) */
function fill(text: string, params: Record<string, string | number>): string {
  return text.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in params ? String(params[k]) : m));
}
