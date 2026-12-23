// src/app/features/client/new-appointment/new-appointment.component.ts
// ─────────────────────────────────────────────────────────────────────────────
// קביעת תור ללקוחה – שני שלבים:
//   1. pick    – שורת משך מעל הלוחות (ממולאת מראש: 30 ללקוחה חדשה, או משך התור האחרון
//                שלא בוטל), לוח חודש עברי קטן שמראה איפה יש מקום
//                (GET /appointments/range-availability), ולצדו לוח שבועי (ראשון–חמישי)
//                עם שעות מוכנות ללחיצה (GET /appointments/week-start-times).
//                לחיצה על יום בחודש מקפיצה את הלוח השבועי לשבוע שלו; לחיצה על שעה פותחת חלון אישור.
//                שינוי המשך טוען מחדש את החודש ואת השבוע.
//   2. success – מסך "התור נקבע!"
//
// כשאין מקום בשבוע: תיבת הצעות (השעה הקרובה ביותר / תור קצר יותר השבוע).
// לחיצה על "התור שלי" פותחת חלון פרטים, ומשם אפשר לבטל.
// ─────────────────────────────────────────────────────────────────────────────

import {
  Component, ChangeDetectionStrategy, DestroyRef, HostListener, OnInit, ViewChild,
  computed, inject, signal
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { AppointmentsService } from '../../../core/services/appointments.service';
import { SettingsService } from '../../../core/services/settings.service';
import { SnackService } from '../../../core/services/snack.service';
import { HebrewCalendarService } from '../../../core/services/hebrew-calendar.service';
import { WeekCalendarComponent } from '../../../shared/components/week-calendar/week-calendar.component';
import { CancelConfirmDialogComponent } from '../../../shared/components/cancel-confirm-dialog/cancel-confirm-dialog.component';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { MonthPickerComponent } from './month-picker/month-picker.component';
import { BookingConfirmDialogComponent } from './booking-confirm-dialog/booking-confirm-dialog.component';
import {
  AppointmentResponse, DayAvailability, DayPart, DayStartTimes, StartTimeOption, WeekStartTimesResponse
} from '../../../core/models';
import { WeekBuiltEvent, formatTime, toLocalDateStr, toLocalISOStr, toMinutes } from '../../../core/utils/calendar.utils';
import { performCancel } from '../../../core/utils/signal.utils';

type Step = 'pick' | 'success';
type PartFilter = 'all' | DayPart;

/** משך ברירת מחדל ללקוחה בלי תורים קודמים */
const DEFAULT_DURATION = 30;
export const MIN_DURATION = 5;
export const MAX_DURATION = 120;
export const DURATION_STEP = 5;
/** כמה זמן מחכים אחרי לחיצה על −/+ לפני טעינה מחדש (כדי לא לטעון בכל לחיצה) */
const DURATION_RELOAD_DELAY_MS = 350;

/** מצמיד משך לטווח החוקי ולכפולה של 5 */
export function clampDuration(value: number): number {
  if (!Number.isFinite(value)) return MIN_DURATION;
  const rounded = Math.round(value / DURATION_STEP) * DURATION_STEP;
  return Math.min(MAX_DURATION, Math.max(MIN_DURATION, rounded));
}
/** כמה שעות מוצגות בכל חלק יום לפני "עוד N שעות" */
const TIMES_SHOWN = 4;
const DAY_MS = 24 * 60 * 60 * 1000;

/** חלק יום (בוקר/ערב) בעמודה של יום אחד */
interface PeriodView {
  key: string;
  part: DayPart;
  name: string;
  mine: AppointmentResponse[];
  times: StartTimeOption[];
  hiddenCount: number;
  expanded: boolean;
  /** המשך ארוך מהמקסימום של חלק היום הזה */
  exceedsMax: boolean;
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-new-appointment',
  standalone: true,
  imports: [
    RouterLink, WeekCalendarComponent, CancelConfirmDialogComponent, IconComponent,
    MonthPickerComponent, BookingConfirmDialogComponent
  ],
  templateUrl: './new-appointment.component.html',
  styleUrls: ['./new-appointment.component.css']
})
export class NewAppointmentComponent implements OnInit {
  private apptService     = inject(AppointmentsService);
  private settingsService = inject(SettingsService);
  private snack           = inject(SnackService);
  private destroyRef      = inject(DestroyRef);
  readonly hebrewCalendar = inject(HebrewCalendarService);

  @ViewChild(WeekCalendarComponent) private weekCal?: WeekCalendarComponent;

  readonly MAX_WEEKS = 8;
  readonly MIN_DURATION = MIN_DURATION;
  readonly MAX_DURATION = MAX_DURATION;
  readonly DURATION_STEP = DURATION_STEP;
  readonly formatTime = formatTime;

  // ─── מצב כללי ────────────────────────────────────────────────────────────
  readonly step = signal<Step>('pick');

  // ─── משך ─────────────────────────────────────────────────────────────────
  readonly duration = signal(DEFAULT_DURATION);
  readonly previousDuration = signal<number | null>(null);
  /** ההיסטוריה נטענה (או נכשלה): רק אז מציגים את הלוחות, כדי לטעון מיד עם המשך הנכון */
  readonly historyReady = signal(false);
  private durationReloadTimer?: ReturnType<typeof setTimeout>;

  // ─── לוח חודשי ───────────────────────────────────────────────────────────
  /** תאריך כלשהו בחודש העברי המוצג */
  readonly monthAnchor  = signal(startOfToday());
  readonly monthDays    = signal<ReadonlyMap<string, DayAvailability>>(new Map());
  readonly monthLoading = signal(false);
  readonly monthFailed = signal(false);
  /** היום שנבחר בלוח החודשי (מודגש גם בלוח השבועי) */
  readonly selectedDate = signal<Date | null>(null);
  /** יום ראשון של השבוע שמוצג בלוח השבועי */
  readonly shownWeekStart = signal<Date | null>(null);
  private monthSub?: Subscription;

  /** היום האחרון בשבוע האחרון שאפשר להגיע אליו */
  readonly maxDate = computed(() => addDays(sundayOf(startOfToday()), this.MAX_WEEKS * 7 + 6));
  private readonly shownMonth = computed(() => this.hebrewCalendar.monthOf(this.monthAnchor()));
  readonly canPrevMonth = computed(() => this.shownMonth().start > startOfToday());
  readonly canNextMonth = computed(() => this.shownMonth().end < this.maxDate());

  // ─── לוח שבועי ───────────────────────────────────────────────────────────
  readonly week      = signal<WeekStartTimesResponse | null>(null);
  readonly loading   = signal(false);
  readonly loadError = signal(false);
  readonly filter    = signal<PartFilter>('all');
  readonly expanded  = signal<ReadonlySet<string>>(new Set());
  /** השבוע המוצג (0 = השבוע הנוכחי) – נשמר כדי לחזור אליו אחרי שינוי משך */
  readonly weekOffset = signal(0);
  private weekStart: Date | null = null;
  private weekSub?: Subscription;

  readonly selectedStart = signal<string | null>(null);

  // ─── התורים של הלקוחה ───────────────────────────────────────────────────
  readonly detailsAppt = signal<AppointmentResponse | null>(null);
  readonly confirmAppt = signal<AppointmentResponse | null>(null);
  readonly cancelling  = signal(false);

  // ─── שלב 3: הצלחה ────────────────────────────────────────────────────────
  readonly bookedSlot = signal<{ start: string; duration: number } | null>(null);

  /** כמה שעות לפני התור עוד אפשר לבטל (מההגדרות, ברירת מחדל 24) */
  readonly cancelHours = computed(() => this.settingsService.settings()?.cancellationDeadlineHours ?? 24);
  readonly eveningMax  = computed(() => this.week()?.eveningMaxDuration ?? this.settingsService.settings()?.eveningMaxDuration ?? null);

  readonly filters: { key: PartFilter; label: string }[] = [
    { key: 'all', label: 'הכל' },
    { key: 'Morning', label: 'בוקר' },
    { key: 'Evening', label: 'ערב' }
  ];

  /** תורים פעילים ועתידיים של הלקוחה */
  private readonly upcomingMine = computed(() => {
    const now = Date.now();
    return this.apptService.myAppointments()
      .filter(a => a.status !== 'Cancelled' && new Date(a.endTime).getTime() > now);
  });

  /** הימים שיש בהם תור של הלקוחה, לסימון בלוח החודשי */
  readonly mineDates = computed<ReadonlySet<string>>(() =>
    new Set(this.upcomingMine().map(a => toLocalDateStr(new Date(a.startTime)))));

  /** האם יש לפחות שעה אחת בשבוע הזה */
  readonly hasAnyTime = computed(() => this.week()?.days.some(d => d.times.length > 0) ?? false);

  /** הערות על חריגה ממקסימום בוקר/ערב (פעם אחת מעל הלוח) */
  readonly maxNotes = computed(() => {
    const w = this.week();
    if (!w) return [];
    const notes: string[] = [];
    const morningExceeds = w.days.some(d => d.morningExceedsMax);
    if (morningExceeds)
      notes.push(`בבוקר ניתן לקבוע תורים עד ${w.morningMaxDuration} דקות.`);
    if (w.days.some(d => d.eveningExceedsMax))
      notes.push(`בערב ניתן לקבוע תורים עד ${w.eveningMaxDuration} דקות${morningExceeds ? '' : ', ולכן מוצגות רק שעות בוקר'}.`);
    return notes;
  });

  /** הצעה: השבוע של השעה הקרובה ביותר (אם הוא בטווח הניווט) */
  readonly nextSuggestion = computed(() => {
    const w = this.week();
    if (!w?.nextAvailable) return null;
    const next = new Date(w.nextAvailable);
    const offset = weekOffsetOf(next);
    return {
      text: `${next.toLocaleDateString('he-IL', { weekday: 'long' })}, ${this.hebrewCalendar.formatDate(next)} · ${formatTime(w.nextAvailable)}`,
      offset,
      reachable: offset <= this.MAX_WEEKS
    };
  });

  ngOnInit(): void {
    this.settingsService.load();

    // היסטוריית התורים: גם להצגת "התור שלי" בלוח וגם למילוי המשך מראש
    this.apptService.getMyHistory().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: list => {
        this.apptService.myAppointments.set(list);
        const last = [...list]
          .filter(a => a.status !== 'Cancelled')
          .sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime())[0];
        if (last) {
          const prev = clampDuration(last.durationMinutes);
          this.previousDuration.set(prev);
          this.duration.set(prev);
        }
        this.onHistoryReady();
      },
      error: () => this.onHistoryReady() // בלי היסטוריה נשארים עם ברירת המחדל
    });

    this.destroyRef.onDestroy(() => clearTimeout(this.durationReloadTimer));
  }

  private onHistoryReady(): void {
    this.historyReady.set(true);
    this.loadMonth(); // הלוח השבועי נבנה ופולט weekBuilt → loadWeek()
  }

  // ─── Esc: סגירת חלון הפרטים (שאר החלונות מטפלים בעצמם) ──────────────────
  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.detailsAppt()) this.detailsAppt.set(null);
  }

  // ─── משך ─────────────────────────────────────────────────────────────────
  /** −/+ בשורת המשך. המספר מתעדכן מיד, והלוחות נטענים מחדש אחרי הפסקה קצרה בלחיצות */
  changeDuration(delta: number): void {
    const next = clampDuration(this.duration() + delta);
    if (next === this.duration()) return;
    this.duration.set(next);
    this.expanded.set(new Set());
    clearTimeout(this.durationReloadTimer);
    this.durationReloadTimer = setTimeout(() => this.reloadAll(), DURATION_RELOAD_DELAY_MS);
  }

  private reloadAll(): void {
    this.loadWeek();
    this.loadMonth();
  }

  restart(): void {
    this.bookedSlot.set(null);
    this.selectedDate.set(null);
    this.weekOffset.set(0);
    this.monthAnchor.set(startOfToday());
    this.week.set(null);
    this.expanded.set(new Set());
    this.step.set('pick');
    this.loadMonth(); // הלוח השבועי נבנה מחדש ופולט weekBuilt → loadWeek()
  }

  // ─── לוח חודשי ───────────────────────────────────────────────────────────
  loadMonth(): void {
    const { start, end } = this.shownMonth();
    const from = sundayOf(start);
    const to = addDays(sundayOf(end), 6);   // עד 6 שבועות = 42 ימים, המקסימום של השרת

    this.monthSub?.unsubscribe();
    this.monthLoading.set(true);
    this.monthFailed.set(false);
    this.monthSub = this.apptService.getRangeAvailability(from, to, this.duration())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: days => {
          this.monthDays.set(new Map(days.map(d => [d.date.substring(0, 10), d])));
          this.monthLoading.set(false);
        },
        // החודש הוא עזר לניווט: אם נכשל, הלוח השבועי עדיין עובד
        error: () => { this.monthDays.set(new Map()); this.monthLoading.set(false); this.monthFailed.set(true); }
      });
  }

  prevMonth(): void {
    this.monthAnchor.set(addDays(this.shownMonth().start, -1));
    this.loadMonth();
  }

  nextMonth(): void {
    this.monthAnchor.set(addDays(this.shownMonth().end, 1));
    this.loadMonth();
  }

  /** לחיצה על יום בחודש: מסמנים אותו ומקפיצים את הלוח השבועי לשבוע שלו */
  onDayPicked(date: Date): void {
    this.selectedDate.set(date);
    const offset = weekOffsetOf(date);
    if (offset !== this.weekOffset()) this.weekCal?.goToWeek(offset);
  }

  // ─── טעינת השבוע ─────────────────────────────────────────────────────────
  onWeekBuilt(event: WeekBuiltEvent): void {
    this.weekOffset.set(event.weekOffset);
    this.weekStart = event.weekStart;
    this.shownWeekStart.set(event.weekStart);
    this.expanded.set(new Set());

    const workDays = event.days.filter(d => !d.isWeekend).map(d => d.date);
    const selected = this.selectedDate();
    if (selected && !workDays.some(d => d.toDateString() === selected.toDateString()))
      this.selectedDate.set(null);

    // החודש עוקב אחרי השבוע: אם אף יום עבודה בשבוע לא בחודש המוצג, עוברים לחודש של השבוע
    const { start, end } = this.shownMonth();
    if (!workDays.some(d => d >= start && d <= end)) {
      this.monthAnchor.set(workDays[0]);
      this.loadMonth();
    }

    this.loadWeek();
  }

  loadWeek(): void {
    if (!this.weekStart) return;
    this.weekSub?.unsubscribe(); // בקשה קודמת (שבוע או משך אחר) כבר לא רלוונטית
    this.loading.set(true);
    this.loadError.set(false);

    this.weekSub = this.apptService.getWeekStartTimes(this.weekStart, this.duration())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: res => { this.week.set(res); this.loading.set(false); },
        error: () => { this.week.set(null); this.loadError.set(true); this.loading.set(false); }
      });
  }

  /** הצעה: מעבר לשבוע של השעה הקרובה ביותר */
  goToNextAvailable(): void {
    const s = this.nextSuggestion();
    if (s?.reachable) this.weekCal?.goToWeek(s.offset);
  }

  /** הצעה: תור קצר יותר באותו שבוע */
  useShorterDuration(minutes: number): void {
    clearTimeout(this.durationReloadTimer);
    this.duration.set(minutes);
    this.expanded.set(new Set());
    this.reloadAll();
  }

  // ─── בניית עמודת יום ─────────────────────────────────────────────────────
  dayData(index: number): DayStartTimes | null {
    return this.week()?.days[index] ?? null;
  }

  /** תורים של הלקוחה ביום מסוים, לפי סדר השעות */
  mineOn(date: Date): AppointmentResponse[] {
    const key = date.toDateString();
    return this.upcomingMine()
      .filter(a => new Date(a.startTime).toDateString() === key)
      .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
  }

  /** חלקי היום (בוקר/ערב) להצגה, לפי הסינון */
  periods(index: number, date: Date): PeriodView[] {
    const day = this.dayData(index);
    const w = this.week();
    if (!day || !w) return [];

    const eveningStart = toMinutes(w.eveningStartTime);
    const mine = this.mineOn(date);
    const filter = this.filter();
    const expanded = this.expanded();

    const parts: { part: DayPart; name: string; exceeds: boolean }[] = [
      { part: 'Morning', name: 'בוקר', exceeds: day.morningExceedsMax },
      { part: 'Evening', name: 'ערב',  exceeds: day.eveningExceedsMax }
    ];

    return parts
      .filter(p => filter === 'all' || filter === p.part)
      .map(p => {
        const key = `${day.date}|${p.part}`;
        const all = day.times.filter(t => t.part === p.part);
        const isExpanded = expanded.has(key);
        return {
          key,
          part: p.part,
          name: p.name,
          mine: mine.filter(a => (toMinutes(a.startTime) >= eveningStart) === (p.part === 'Evening')),
          times: isExpanded ? all : all.slice(0, TIMES_SHOWN),
          hiddenCount: Math.max(0, all.length - TIMES_SHOWN),
          expanded: isExpanded,
          exceedsMax: p.exceeds
        };
      })
      // חלק יום ריק לגמרי לא מוצג (למשל ערב בלי משמרת)
      .filter(p => p.times.length > 0 || p.mine.length > 0 || p.hiddenCount > 0 || p.exceedsMax);
  }

  toggleExpanded(key: string): void {
    this.expanded.update(set => {
      const next = new Set(set);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  timeAria(t: StartTimeOption): string {
    const d = new Date(t.start);
    const base = `${d.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })} בשעה ${formatTime(t.start)}`;
    return t.isRecommended ? `${base}, מומלץ` : base;
  }

  // ─── שלב 2→3: אישור והצלחה ───────────────────────────────────────────────
  selectTime(t: StartTimeOption): void {
    this.selectedStart.set(t.start);
  }

  onBooked(): void {
    const start = this.selectedStart();
    this.selectedStart.set(null);
    if (start) this.bookedSlot.set({ start, duration: this.duration() });
    this.previousDuration.set(this.duration());
    this.apptService.loadMyAppointments();
    this.step.set('success');
  }

  onSlotTaken(): void {
    this.selectedStart.set(null);
    this.snack.error('השעה הזו נתפסה הרגע. הנה השעות המעודכנות.');
    this.reloadAll();
  }

  // ─── התור שלי: פרטים וביטול ──────────────────────────────────────────────
  openDetails(appt: AppointmentResponse): void {
    this.detailsAppt.set(appt);
  }

  canCancel(appt: AppointmentResponse): boolean {
    return new Date(appt.startTime).getTime() - Date.now() > this.cancelHours() * 60 * 60 * 1000;
  }

  askCancel(appt: AppointmentResponse): void {
    this.detailsAppt.set(null);
    this.confirmAppt.set(appt);
  }

  confirmCancel(): void {
    const appt = this.confirmAppt();
    if (!appt) return;
    performCancel(
      this.apptService.cancel(appt.id),
      this.cancelling,
      () => {
        this.snack.success('התור בוטל בהצלחה');
        this.confirmAppt.set(null);
        this.apptService.myAppointments.update(list =>
          list.map(a => a.id === appt.id ? { ...a, status: 'Cancelled' as const } : a));
        this.reloadAll();
      },
      () => this.snack.error('שגיאה בביטול התור'),
      this.destroyRef
    );
  }

  // ─── עזרי תצוגה ──────────────────────────────────────────────────────────
  timeRange(start: string, minutes: number): string {
    const end = new Date(new Date(start).getTime() + minutes * 60_000);
    return `${formatTime(start)} – ${formatTime(toLocalISOStr(end))}`;
  }

  longDate(iso: string): string {
    return new Date(iso).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }
}

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

function sundayOf(d: Date): Date {
  return addDays(d, -d.getDay());
}

/** מספר השבועות בין השבוע הנוכחי לשבוע של התאריך (0 = השבוע הנוכחי) */
function weekOffsetOf(date: Date): number {
  const sundayOf = (d: Date) => {
    const s = new Date(d);
    s.setHours(12, 0, 0, 0); // צהריים – עמיד למעברי שעון קיץ/חורף
    s.setDate(s.getDate() - s.getDay());
    return s.getTime();
  };
  return Math.round((sundayOf(date) - sundayOf(new Date())) / (7 * DAY_MS));
}
