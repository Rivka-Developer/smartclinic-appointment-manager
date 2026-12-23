// src/app/features/client/new-appointment/month-picker/month-picker.component.ts
// ─────────────────────────────────────────────────────────────────────────────
// לוח חודש עברי קטן לצד הלוח השבועי בקביעת תור.
//
// כל יום מסומן לפי המקום שיש בו למשך שהלקוחה בחרה (נקודה ירוקה / כתומה,
// קו חוצה כשאין מקום), התורים שלה מסומנים בפס כחול, והשבוע שמוצג בלוח השבועי
// מודגש. לחיצה על יום פולטת dayPicked, וההורה מקפיץ את הלוח השבועי לשבוע שלו.
//
// הרכיב מציג בלבד: את הנתונים (סיכום הימים) ואת החודש המוצג מנהל ההורה.
// ─────────────────────────────────────────────────────────────────────────────

import { Component, ChangeDetectionStrategy, computed, inject, input, output } from '@angular/core';
import { HebrewCalendarService } from '../../../../core/services/hebrew-calendar.service';
import { DayAvailability } from '../../../../core/models';
import { toLocalDateStr } from '../../../../core/utils/calendar.utils';

/** מכאן ומעלה שעות פנויות ביום נחשב "הרבה מקום" */
const MANY_FREE = 6;
const DAY_NAMES = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
const FULL_DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

type Level = 'many' | 'few' | 'none' | 'off' | 'unknown';

interface MonthCell {
  key: string;
  date: Date;
  inMonth: boolean;
  label: string;
  level: Level;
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
  private hebrewCalendar = inject(HebrewCalendarService);

  /** תאריך כלשהו בחודש העברי המוצג */
  readonly anchor       = input.required<Date>();
  /** סיכום הימים, לפי מפתח "YYYY-MM-DD" (ריק בזמן טעינה) */
  readonly days         = input<ReadonlyMap<string, DayAvailability>>(new Map());
  /** יום ראשון של השבוע שמוצג בלוח השבועי */
  readonly weekStart    = input<Date | null>(null);
  readonly selectedDate = input<Date | null>(null);
  /** ימים שיש בהם תור של הלקוחה ("YYYY-MM-DD") */
  readonly mineDates    = input<ReadonlySet<string>>(new Set());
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

  readonly dayNames = DAY_NAMES;

  private readonly month = computed(() => this.hebrewCalendar.monthOf(this.anchor()));
  readonly title = computed(() => this.month().title);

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
    const thisSunday = sundayOf(today);

    const cells: MonthCell[] = [];
    const last = addDays(sundayOf(end), 6);
    for (let d = sundayOf(start); d <= last; d = addDays(d, 1)) {
      const key = toLocalDateStr(d);
      const inMonth = d >= start && d <= end;
      const isWeekend = d.getDay() >= 5;
      const beyond = d > maxDate;
      const level = beyond ? 'off' : this.levelOf(days.get(key));
      const mine = mineDates.has(key);
      const hebrew = this.hebrewCalendar.formatDate(d);

      cells.push({
        key,
        date: d,
        inMonth,
        label: hebrew.split(' ')[0],
        level,
        mine,
        inWeek: !!week && sameDay(sundayOf(d), week),
        selected: sameDay(d, selected),
        today: sameDay(d, today),
        disabled: !inMonth || isWeekend || beyond || d < thisSunday,
        aria: this.ariaOf(d, hebrew, level, days.get(key), mine)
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
    const parts = [`יום ${FULL_DAY_NAMES[d.getDay()]}, ${hebrew}, ${d.getDate()}/${d.getMonth() + 1}`];
    if (level === 'many' || level === 'few')
      parts.push(day!.freeCount === 1 ? 'שעה פנויה אחת' : `${day!.freeCount} שעות פנויות`);
    else if (level === 'none') parts.push('אין מקום');
    if (mine) parts.push('יש לך תור');
    return parts.join(', ');
  }
}
