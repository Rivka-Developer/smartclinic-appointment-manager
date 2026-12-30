// src/app/features/admin/calendar/admin-calendar.component.ts
// יומן המנהלת: לוח שבועי עם תורים, משמרות וזמן פנוי, ולצדו חודש עם מפת עומס.
// רשימת ההמתנה: תג "N ממתינות" בכותרת כל יום, וחלון "ממתינות השבוע" מקובץ לפי לקוחה.
// בביטול תור המנהלת בוחרת אם לשלוח מייל לממתינות ליום הזה.

import { Component, DestroyRef, HostListener, inject, signal, computed, OnInit, ViewChild, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { I18nService } from '../../../core/i18n/i18n.service';
import { DateDisplayService } from '../../../core/i18n/date-display.service';
import { AppointmentsService } from '../../../core/services/appointments.service';
import { SettingsService } from '../../../core/services/settings.service';
import { SnackService } from '../../../core/services/snack.service';
import { WaitlistService } from '../../../core/services/waitlist.service';
import { ShiftDialogComponent } from '../shift-dialog/shift-dialog.component';
import { CancelConfirmDialogComponent } from '../../../shared/components/cancel-confirm-dialog/cancel-confirm-dialog.component';
import { WeekCalendarComponent } from '../../../shared/components/week-calendar/week-calendar.component';
import { WeeklyTemplateComponent } from '../weekly-template/weekly-template.component';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { MonthPickerComponent } from '../../../shared/components/month-picker/month-picker.component';
import { Subscription, catchError, forkJoin, of } from 'rxjs';
import { AdminWaitlistEntryResponse, AppointmentResponse, DayLoad, WorkShiftResponse, TimeBlockDto } from '../../../core/models';
import { formatTime, formatTimeSpan, toLocalDateStr, toMinutes, WeekDayBase, WeekBuiltEvent } from '../../../core/utils/calendar.utils';
import { performCancel } from '../../../core/utils/signal.utils';

/** נתוני יום בתצוגת המנהלת */
interface AdminDayData extends WeekDayBase {
  loaded: boolean;
  shifts: WorkShiftResponse[];
  appointments: AppointmentResponse[];
  freeBlocks: TimeBlockDto[];
}

/** פריט ממוין בעמודת יום (תור קיים או בלוק פנוי) */
interface SortedItem {
  kind: 'appt' | 'free';
  appt: AppointmentResponse | null;
  block: TimeBlockDto | null;
  startMs: number;
  isEvening: boolean;
  isFirstEvening: boolean;
}

/** לקוחה אחת בחלון רשימת ההמתנה, עם כל הימים שהיא ממתינה להם */
interface WaitlistClientGroup {
  clientId: string;
  name: string;
  phone: string;
  entries: AdminWaitlistEntryResponse[];
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-admin-calendar',
  standalone: true,
  imports: [DatePipe, WeekCalendarComponent, ShiftDialogComponent, CancelConfirmDialogComponent, WeeklyTemplateComponent, IconComponent, MonthPickerComponent],
  templateUrl: './admin-calendar.component.html',
  styleUrls: ['./admin-calendar.component.scss']
})
export class AdminCalendarComponent implements OnInit {
  private apptService        = inject(AppointmentsService);
  private settingsService    = inject(SettingsService);
  private snack              = inject(SnackService);
  private waitlistService    = inject(WaitlistService);
  private destroyRef         = inject(DestroyRef);
  protected router           = inject(Router);
  private route              = inject(ActivatedRoute);
  readonly dates             = inject(DateDisplayService);
  readonly i18n              = inject(I18nService);
  readonly t                 = this.i18n.t;

  /** ?date=YYYY-MM-DD (למשל אחרי קביעת תור): היומן נפתח על השבוע של היום הזה ומדגיש אותו */
  private readonly paramDate = parseDateParam(this.route.snapshot.queryParamMap.get('date'));
  /** בלי תאריך בקישור: בשישי ובשבת ימי העבודה של השבוע כבר עברו, אז נפתחים על השבוע הבא */
  readonly initialWeek = this.paramDate ? weekOffsetOf(this.paramDate) : (new Date().getDay() >= 5 ? 1 : 0);

  loading       = signal(false);
  weekDays      = signal<AdminDayData[]>([]);
  currentWeekStart = signal<Date | null>(null);

  readonly eveningStartMinutes = this.settingsService.eveningStartMinutes;

  // ─── מצב דיאלוג משמרות ────────────────────────────────────────────────────
  shiftDialogDay = signal<AdminDayData | null>(null);

  // ─── מצב דיאלוג ביטול ─────────────────────────────────────────────────────
  cancelAppt = signal<AppointmentResponse | null>(null);
  cancelling = signal(false);

  // ─── חלון פרטי תור ───────────────────────────────────────────────────────
  detailsAppt = signal<AppointmentResponse | null>(null);

  // ─── רשימת ההמתנה ────────────────────────────────────────────────────────
  /** הרישומים של השבוע המוצג */
  readonly waitlist = signal<AdminWaitlistEntryResponse[]>([]);
  /** החלון פתוח: date = יום אחד, null = כל השבוע */
  readonly waitlistView = signal<{ date: Date | null } | null>(null);

  /** הרישומים לפי יום (yyyy-MM-dd) */
  private readonly waitlistByDay = computed(() => {
    const map = new Map<string, AdminWaitlistEntryResponse[]>();
    for (const e of this.waitlist()) {
      const key = e.date.substring(0, 10);
      map.set(key, [...(map.get(key) ?? []), e]);
    }
    return map;
  });

  /** החלון: הרישומים (של היום או של השבוע), מקובצים לפי לקוחה לפי סדר ההרשמה */
  readonly waitlistGroups = computed<WaitlistClientGroup[]>(() => {
    const view = this.waitlistView();
    if (!view) return [];
    const entries = view.date ? this.waitingOn(view.date) : this.waitlist();
    const groups = new Map<string, WaitlistClientGroup>();
    for (const e of [...entries].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
      const g = groups.get(e.clientId) ?? { clientId: e.clientId, name: e.clientName, phone: e.clientPhone, entries: [] };
      g.entries.push(e);
      groups.set(e.clientId, g);
    }
    for (const g of groups.values())
      g.entries.sort((a, b) => a.date.localeCompare(b.date) || (a.part === b.part ? 0 : a.part === 'Morning' ? -1 : 1));
    return [...groups.values()];
  });

  /** כמה לקוחות שונות ממתינות השבוע */
  readonly waitingClientsCount = computed(() => new Set(this.waitlist().map(e => e.clientId)).size);

  // ─── לוח חודשי עם מפת עומס ───────────────────────────────────────────────
  /** כמה שבועות אחורה וקדימה אפשר לדפדף (כמו בלוח השבועי) */
  private readonly WEEKS_RANGE = 52;
  readonly monthAnchor  = signal(this.paramDate ?? startOfToday());
  readonly monthLoads   = signal<ReadonlyMap<string, DayLoad>>(new Map());
  readonly monthLoading = signal(false);
  readonly monthFailed  = signal(false);
  /** היום שנבחר בחודש (מודגש גם בלוח השבועי) */
  readonly selectedDate = signal<Date | null>(this.paramDate);
  readonly minDate = addDays(sundayOf(startOfToday()), -this.WEEKS_RANGE * 7);
  readonly maxDate = addDays(sundayOf(startOfToday()), this.WEEKS_RANGE * 7 + 6);
  private readonly shownMonth = computed(() => this.dates.monthOf(this.monthAnchor()));
  readonly canPrevMonth = computed(() => this.shownMonth().start > this.minDate);
  readonly canNextMonth = computed(() => this.shownMonth().end < this.maxDate);
  private monthSub?: Subscription;
  private weekSub?: Subscription;

  // ─── חשיפת פונקציות עזר לתבנית ─────────────────────────────────────────
  readonly formatTime     = formatTime;
  readonly formatTimeSpan = formatTimeSpan;

  readonly hasAnyEveningItems = computed(() =>
    this.weekDays().some(day => this.eveningItems(day).length > 0)
  );

  ngOnInit(): void {
    this.settingsService.load();
  }

  // ─── מגיב לבניית שבוע מה-WeekCalendarComponent ───────────────────────────
  onWeekBuilt(event: WeekBuiltEvent): void {
    this.currentWeekStart.set(event.weekStart);
    this.syncMonthToWeek(event);
    this.loadMonth(); // כל בנייה מחדש (דפדוף, משמרת, ביטול) מרעננת גם את העומס
    const days: AdminDayData[] = event.days.map(d => ({
      ...d, loaded: false, shifts: [], appointments: [], freeBlocks: []
    }));
    this.weekDays.set(days);
    this.loading.set(true);

    // שתי קריאות לכל השבוע: התורים, ומשמרות + חלונות פנויים לכל יום
    this.weekSub?.unsubscribe();
    this.weekSub = forkJoin({
      appts: this.apptService.getAdminCalendar(event.weekStart, event.weekEnd),
      days:  this.apptService.getAdminWeek(event.weekStart, event.weekEnd),
      // רשימת ההמתנה היא תוספת: אם נכשלה, היומן עדיין נטען
      waitlist: this.waitlistService.getAdminRange(event.weekStart, event.weekEnd).pipe(catchError(() => of([])))
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ appts, days: adminDays, waitlist }) => {
        // ימים שעברו לא מעניינים: אי אפשר כבר לקבוע בהם תור
        const today = toLocalDateStr(startOfToday());
        this.waitlist.set(waitlist.filter(e => e.date.substring(0, 10) >= today));
        const byDate = new Map(adminDays.map(d => [d.date.substring(0, 10), d]));
        this.weekDays.set(days.map(day => {
          const data = day.isWeekend ? undefined : byDate.get(toLocalDateStr(day.date)); // סופ"ש – בלי משמרות וזמינות
          return {
            ...day,
            loaded: true,
            shifts: data?.shifts ?? [],
            freeBlocks: data?.freeBlocks ?? [],
            appointments: appts.filter(a => new Date(a.startTime).toDateString() === day.date.toDateString())
          };
        }));
        this.loading.set(false);
      },
      error: () => {
        this.waitlist.set([]);
        this.weekDays.set(days.map(d => ({ ...d, loaded: true })));
        this.loading.set(false);
        this.snack.error(this.t().adminCalendar.loadFailed);
      }
    });
  }

  // ─── דיאלוג משמרות ────────────────────────────────────────────────────────
  onDayHeaderClick(e: { day: WeekDayBase; index: number }): void {
    if (!e.day.isWeekend) {
      this.shiftDialogDay.set(this.weekDays()[e.index]);
    }
  }

  @ViewChild(WeekCalendarComponent) weekCal!: WeekCalendarComponent;

  onShiftChanged(): void {
    this.shiftDialogDay.set(null);
    this.weekCal.rebuildWeek();
  }

  // ─── דיאלוג ביטול ─────────────────────────────────────────────────────────
  openCancelDialog(appt: AppointmentResponse): void {
    if (appt.status === 'Cancelled') return;
    this.cancelAppt.set(appt);
  }

  /** notifyWaitlist: הבחירה של המנהלת בחלון האישור */
  doCancel(notifyWaitlist: boolean): void {
    const appt = this.cancelAppt();
    if (!appt) return;
    performCancel(
      this.apptService.cancel(appt.id, notifyWaitlist),
      this.cancelling,
      () => { this.snack.success(this.t().adminCalendar.cancelled); this.cancelAppt.set(null); this.weekCal.rebuildWeek(); },
      err => this.snack.error(this.i18n.errorText(err, this.t().adminCalendar.cancelFailed)),
      this.destroyRef
    );
  }

  // ─── לוח חודשי ───────────────────────────────────────────────────────────
  /** אם אף יום עבודה בשבוע לא בחודש המוצג – עוברים לחודש של השבוע; בחירה מחוץ לשבוע מתבטלת */
  private syncMonthToWeek(event: WeekBuiltEvent): void {
    const workDays = event.days.filter(d => !d.isWeekend).map(d => d.date);
    const selected = this.selectedDate();
    if (selected && !workDays.some(d => d.toDateString() === selected.toDateString()))
      this.selectedDate.set(null);
    const { start, end } = this.shownMonth();
    if (!workDays.some(d => d >= start && d <= end)) this.monthAnchor.set(workDays[0]);
  }

  loadMonth(): void {
    const { start, end } = this.shownMonth();
    this.monthSub?.unsubscribe();
    this.monthLoading.set(true);
    this.monthFailed.set(false);
    this.monthSub = this.apptService.getDayLoad(sundayOf(start), addDays(sundayOf(end), 6))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: days => {
          this.monthLoads.set(new Map(days.map(d => [d.date.substring(0, 10), d])));
          this.monthLoading.set(false);
        },
        error: () => { this.monthLoads.set(new Map()); this.monthLoading.set(false); this.monthFailed.set(true); }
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
    if (offset !== this.weekCal.weekOffset()) this.weekCal.goToWeek(offset);
  }

  // ─── חלון פרטי תור ───────────────────────────────────────────────────────
  openDetails(appt: AppointmentResponse): void {
    this.detailsAppt.set(appt);
  }

  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: Event): void {
    if (event.defaultPrevented) return; // חלון אישור פתוח מעל וטיפל ב-Esc בעצמו
    if (this.detailsAppt()) this.detailsAppt.set(null);
    else if (this.waitlistView()) this.waitlistView.set(null);
  }

  // ─── רשימת ההמתנה ────────────────────────────────────────────────────────
  /** הרישומים ליום מסוים */
  waitingOn(date: Date): AdminWaitlistEntryResponse[] {
    return this.waitlistByDay().get(toLocalDateStr(date)) ?? [];
  }

  /** כמה לקוחות שונות ממתינות ליום של התור – לתיבת הסימון בחלון הביטול */
  waitingCountFor(appt: AppointmentResponse): number {
    return new Set(this.waitingOn(new Date(appt.startTime)).map(e => e.clientId)).size;
  }

  /** "2 ממתינות" / "ממתינה אחת" */
  waitingLabel(date: Date): string {
    const count = new Set(this.waitingOn(date).map(e => e.clientId)).size;
    const w = this.t().waitlist;
    return count === 1 ? w.adminOne : this.i18n.format(w.adminMany, { count });
  }

  openWaitlist(date: Date | null): void {
    this.waitlistView.set({ date });
  }

  /** מהחלון לקביעת תור: הלקוחה בחורה, והמסך נפתח על היום הראשון שהיא ממתינה לו */
  bookFromWaitlist(g: WaitlistClientGroup): void {
    this.waitlistView.set(null);
    this.router.navigate(['/admin/book'], {
      queryParams: { phone: g.phone, name: g.name, date: g.entries[0].date.substring(0, 10) }
    });
  }

  /** "נשלחו 2 מיילים" / "עוד לא נשלח מייל" */
  emailsLabel(e: AdminWaitlistEntryResponse): string {
    const w = this.t().waitlist;
    if (e.emailsSent <= 0) return w.adminNoEmails;
    return e.emailsSent === 1 ? w.adminEmailOne : this.i18n.format(w.adminEmails, { count: e.emailsSent });
  }

  /** אפשר לבטל תור שעוד לא התחיל ולא בוטל */
  canCancel(appt: AppointmentResponse): boolean {
    return appt.status !== 'Cancelled' && new Date(appt.startTime).getTime() > Date.now();
  }

  /** מחלון הפרטים לחלון אישור הביטול */
  askCancel(appt: AppointmentResponse): void {
    this.detailsAppt.set(null);
    this.openCancelDialog(appt);
  }

  // ─── מעבר לקביעת תור ─────────────────────────────────────────────────────
  /** תור נוסף ללקוחה של התור – מסך הקביעה נפתח כשהיא כבר בחורה */
  bookAnother(appt: AppointmentResponse): void {
    this.detailsAppt.set(null);
    this.router.navigate(['/admin/book'], { queryParams: { phone: appt.clientPhone, name: appt.clientName } });
  }

  /** לחיצה על זמן פנוי: מסך הקביעה נפתח על היום הזה */
  openBookingForDay(date: Date): void {
    this.router.navigate(['/admin/book'], { queryParams: { date: toLocalDateStr(date) } });
  }

  // ─── עיבוד פריטים לתצוגה ──────────────────────────────────────────────────

  sortedItems(day: AdminDayData): SortedItem[] {
    const evMin = this.eveningStartMinutes();
    const raw: Omit<SortedItem, 'isEvening' | 'isFirstEvening'>[] = [
      ...day.appointments.map(a => ({ kind: 'appt' as const, appt: a, block: null, startMs: toMinutes(a.startTime) })),
      ...day.freeBlocks.map(b => ({ kind: 'free' as const, appt: null, block: b, startMs: toMinutes(b.start) }))
    ];
    raw.sort((a, b) => {
      if (a.startMs !== b.startMs) return a.startMs - b.startMs;
      return a.kind === b.kind ? 0 : a.kind === 'appt' ? -1 : 1;
    });
    let foundFirstEvening = false;
    return raw.map(item => {
      const isEvening = item.startMs >= evMin;
      const isFirstEvening = isEvening && !foundFirstEvening;
      if (isFirstEvening) foundFirstEvening = true;
      return { ...item, isEvening, isFirstEvening };
    });
  }

  morningItems(day: AdminDayData): SortedItem[] {
    return this.sortedItems(day).filter(item => !item.isEvening);
  }

  eveningItems(day: AdminDayData): SortedItem[] {
    return this.sortedItems(day).filter(item => item.isEvening);
  }

  isEveningTime(ts: string): boolean {
    return toMinutes(ts) >= this.eveningStartMinutes();
  }

  // ─── תוויות לתצוגה ──────────────────────────────────────────────────────

  /** רווח פנוי קצר מזה מוצג כפס דק, כדי שלא ייראה כמו מקום לתור רגיל */
  readonly SHORT_GAP_MINUTES = 30;

  /** "09:00–09:35" – שעת התחלה וסיום של תור */
  apptRange(a: AppointmentResponse): string {
    return `${formatTime(a.startTime)}–${formatTime(a.endTime)}`;
  }

  /** "45 דק׳", "שעה", "שעתיים", "5 שעות", "4:20 ש׳" */
  durationLabel(minutes: number): string {
    const t = this.t().adminCalendar;
    const f = (text: string, p: Record<string, number>) => this.i18n.format(text, p);
    if (minutes < 60) return f(t.durMin, { m: minutes });
    const h = Math.floor(minutes / 60), m = minutes % 60;
    if (m) return h === 1 ? f(t.durHourMin, { m }) : f(t.durHoursMin, { h, m });
    return h === 1 ? t.durHour : h === 2 ? t.durTwoHours : f(t.durHours, { h });
  }

  /** סיכום לכותרת היום: "2 תורים · 30% תפוס". ריק ביום בלי משמרות ובלי תורים */
  daySummary(day: AdminDayData): string {
    const active = day.appointments.filter(a => a.status !== 'Cancelled');
    const shiftMinutes = day.shifts.reduce((sum, s) => sum + toMinutes(s.endTime) - toMinutes(s.startTime), 0);
    if (!shiftMinutes && !active.length) return '';
    const mp = this.t().monthPicker;
    const count = active.length === 0 ? this.t().adminCalendar.noAppts
      : active.length === 1 ? mp.apptOne : this.i18n.format(mp.apptMany, { count: active.length });
    if (!shiftMinutes) return count;
    const booked = active.reduce((sum, a) => sum + a.durationMinutes, 0);
    const percent = Math.min(100, Math.round(booked / shiftMinutes * 100));
    return `${count} · ${this.i18n.format(mp.booked, { percent })}`;
  }

  toAppt(item: SortedItem): AppointmentResponse { return item.appt as AppointmentResponse; }
  toBlock(item: SortedItem): TimeBlockDto       { return item.block as TimeBlockDto; }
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
  const noonSunday = (d: Date) => {
    const s = new Date(d);
    s.setHours(12, 0, 0, 0); // צהריים – עמיד למעברי שעון קיץ/חורף
    s.setDate(s.getDate() - s.getDay());
    return s.getTime();
  };
  return Math.round((noonSunday(date) - noonSunday(new Date())) / (7 * 24 * 60 * 60 * 1000));
}

/** "YYYY-MM-DD" → תאריך מקומי, או null אם הפרמטר חסר או לא תקין */
function parseDateParam(param: string | null): Date | null {
  if (!param || !/^\d{4}-\d{2}-\d{2}$/.test(param)) return null;
  const [y, m, d] = param.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return isNaN(date.getTime()) ? null : date;
}
