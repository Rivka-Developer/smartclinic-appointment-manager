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
// כשאין מקום בשבוע: שורת הצעות (השעה הקרובה ביותר / תור קצר יותר השבוע).
// לחיצה על "התור שלי" פותחת חלון פרטים, ומשם אפשר לבטל.
//
// רשימת ההמתנה (לקוחה בלבד): ביום מלא, ביום בלי משמרות, או ביום שבחלק ממנו אין מקום
// למשך שנבחר – קישור "הודיעו לי אם יתפנה מקום". הוא פותח חלון לבחירת בוקר/ערב,
// והרישום נשמר עם המשך הנוכחי. יום שהיא כבר רשומה אליו מסומן בתג.
//
// מצב מנהלת (/admin/book, data.admin = true) – אותו מסך, ובנוסף:
//   • בחירת לקוחה בראש הלוח (קיימת או חדשה). המשך ממולא מהתור האחרון שלה,
//     והתורים שלה מסומנים בלוחות. אפשר לדפדף בלוח עוד לפני שנבחרה לקוחה.
//   • "הקרובים": השעה הראשונה בכל אחד מ-3 הימים הקרובים שיש בהם מקום – לשיחת טלפון.
//   • "שעה אחרת": שעה מדויקת שאינה ברשימה (השרת בודק שהיא פנויה).
//   • עד שנה קדימה, וימים שנסגרו לרישום ללקוחות עדיין פתוחים לה.
//   • פרמטרים: ?phone=…&name=… בוחרים לקוחה מראש, ?date=YYYY-MM-DD פותח על היום הזה.
// ─────────────────────────────────────────────────────────────────────────────

import {
  Component, ChangeDetectionStrategy, DestroyRef, HostListener, OnInit, ViewChild,
  computed, inject, signal
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription, forkJoin } from 'rxjs';
import { AppointmentsService } from '../../../core/services/appointments.service';
import { SettingsService } from '../../../core/services/settings.service';
import { SnackService } from '../../../core/services/snack.service';
import { UsersService } from '../../../core/services/users.service';
import { WaitlistService } from '../../../core/services/waitlist.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { DateDisplayService } from '../../../core/i18n/date-display.service';
import { WeekCalendarComponent } from '../../../shared/components/week-calendar/week-calendar.component';
import { CancelConfirmDialogComponent } from '../../../shared/components/cancel-confirm-dialog/cancel-confirm-dialog.component';
import { AddToCalendarComponent } from '../../../shared/components/add-to-calendar/add-to-calendar.component';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { MonthPickerComponent } from '../../../shared/components/month-picker/month-picker.component';
import { BookingConfirmDialogComponent } from './booking-confirm-dialog/booking-confirm-dialog.component';
import { ClientPickerComponent, PickedClient } from '../../admin/client-picker/client-picker.component';
import {
  AppointmentResponse, DayAvailability, DayPart, DayStartTimes, StartTimeOption, WAITLIST_MAX_DAYS, WAITLIST_MAX_EMAILS,
  WaitlistEntryResponse, WeekStartTimesResponse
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

/** חלק יום בחלון ההרשמה לרשימת ההמתנה */
interface WaitlistPartOption {
  part: DayPart;
  name: string;
  /** הרישום הקיים שלה לחלק הזה, אם יש */
  joined: WaitlistEntryResponse | null;
  /** אפשר להירשם: אין בחלק הזה שעות פנויות למשך הזה, אין לה תור ביום, והמשך לא ארוך מהמקסימום של חלק היום */
  canJoin: boolean;
  /** יש בחלק הזה שעות פנויות למשך הזה */
  hasRoom: boolean;
  /** כבר יש לה תור ביום הזה (השרת לא שולח לה מייל במקרה כזה) */
  hasAppt: boolean;
}

/** מה מוצג בתחתית עמודת יום לגבי רשימת ההמתנה */
interface WaitlistDayView {
  /** טקסט התג "בהמתנה · ..."; null = היא לא רשומה ליום הזה */
  joinedLabel: string | null;
  /** טקסט הקישור להרשמה; null = אין חלק יום (בסינון הנוכחי) שאפשר להירשם אליו */
  joinLabel: string | null;
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-new-appointment',
  standalone: true,
  imports: [
    RouterLink, WeekCalendarComponent, CancelConfirmDialogComponent, IconComponent,
    MonthPickerComponent, BookingConfirmDialogComponent, ClientPickerComponent,
    AddToCalendarComponent
  ],
  templateUrl: './new-appointment.component.html',
  styleUrls: ['./new-appointment.component.scss']
})
export class NewAppointmentComponent implements OnInit {
  private apptService     = inject(AppointmentsService);
  private settingsService = inject(SettingsService);
  private snack           = inject(SnackService);
  private destroyRef      = inject(DestroyRef);
  private usersService    = inject(UsersService);
  private waitlist        = inject(WaitlistService);
  private route           = inject(ActivatedRoute);
  private router          = inject(Router);
  readonly dates          = inject(DateDisplayService);
  readonly i18n           = inject(I18nService);
  readonly t              = this.i18n.t;

  @ViewChild(WeekCalendarComponent) private weekCal?: WeekCalendarComponent;
  @ViewChild(ClientPickerComponent) private picker?: ClientPickerComponent;

  /** מנהלת שקובעת תור עבור לקוחה (נתיב /admin/book) */
  readonly isAdmin = this.route.snapshot.data['admin'] === true;

  /** כמה שבועות קדימה אפשר לדפדף: ללקוחה 8, למנהלת שנה */
  readonly MAX_WEEKS = this.isAdmin ? 52 : 8;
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
  /** תאריך כלשהו בחודש המוצג (עברי בעברית, לועזי באנגלית) */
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
  private readonly shownMonth = computed(() => this.dates.monthOf(this.monthAnchor()));
  readonly canPrevMonth = computed(() => this.shownMonth().start > startOfToday());
  readonly canNextMonth = computed(() => this.shownMonth().end < this.maxDate());

  // ─── לוח שבועי ───────────────────────────────────────────────────────────
  readonly week      = signal<WeekStartTimesResponse | null>(null);
  readonly loading   = signal(false);
  readonly loadError = signal(false);
  readonly filter    = signal<PartFilter>('all');
  readonly expanded  = signal<ReadonlySet<string>>(new Set());
  /** השבוע המוצג (0 = השבוע הנוכחי) – נשמר כדי לחזור אליו אחרי שינוי משך.
   *  בשישי ובשבת השבוע הנוכחי כבר נגמר, אז פותחים על השבוע הבא */
  readonly weekOffset = signal(firstWeekOffset());
  /** בטעינה הראשונה, אם בשבוע הפתוח אין יותר אפשרות לקבוע, קופצים לשבוע של השעה הקרובה */
  private autoJumpPending = true;
  private weekStart: Date | null = null;
  private weekSub?: Subscription;

  readonly selectedStart = signal<string | null>(null);

  // ─── התורים של הלקוחה ───────────────────────────────────────────────────
  readonly detailsAppt = signal<AppointmentResponse | null>(null);
  readonly confirmAppt = signal<AppointmentResponse | null>(null);
  readonly cancelling  = signal(false);

  // ─── רשימת ההמתנה (לקוחה) ────────────────────────────────────────────────
  readonly WAITLIST_MAX_DAYS = WAITLIST_MAX_DAYS;
  readonly WAITLIST_MAX_EMAILS = WAITLIST_MAX_EMAILS;
  /** החלון פתוח על היום הזה (index בשבוע המוצג + התאריך) */
  readonly waitlistDialog = signal<{ index: number; date: Date } | null>(null);
  /** חלקי היום שסומנו בחלון */
  readonly waitlistPicked = signal<ReadonlySet<DayPart>>(new Set());
  readonly waitlistSaving = signal(false);
  /** הרישום שההסרה שלו באמצע */
  readonly waitlistLeavingId = signal<string | null>(null);

  /** הרישומים שלה לפי יום (yyyy-MM-dd) */
  private readonly waitlistByDay = computed(() => {
    const map = new Map<string, WaitlistEntryResponse[]>();
    for (const e of this.waitlist.mine()) {
      const key = e.date.substring(0, 10);
      map.set(key, [...(map.get(key) ?? []), e]);
    }
    return map;
  });

  /** חלקי היום בחלון הפתוח, עם המצב של כל אחד */
  readonly waitlistOptions = computed<WaitlistPartOption[]>(() => {
    const open = this.waitlistDialog();
    return open ? this.waitlistPartOptions(open.index, open.date) : [];
  });

  // ─── שלב 3: הצלחה ────────────────────────────────────────────────────────
  readonly bookedSlot = signal<{ start: string; duration: number } | null>(null);

  // ─── מנהלת: הלקוחה, השעות הקרובות ושעה ידנית ─────────────────────────────
  readonly client        = signal<PickedClient | null>(null);
  readonly clientAppts   = signal<AppointmentResponse[]>([]);
  /** טוענים את ההיסטוריה של הלקוחה שנבחרה (או מחפשים את הלקוחה מהקישור) */
  readonly clientLoading = signal(false);
  readonly nextTimes     = signal<StartTimeOption[]>([]);
  /** השעה שנבחרה הוקלדה ידנית ("שעה אחרת") */
  readonly manualPick    = signal(false);
  readonly manualOpen    = signal(false);
  readonly manualDate    = signal('');
  readonly manualTime    = signal('');
  readonly manualError   = signal<string | null>(null);
  private clientSub?: Subscription;
  private nextSub?: Subscription;

  /** פרטי הלקוחה לחלון האישור (רק במצב מנהלת) */
  readonly confirmClient = computed(() => {
    const c = this.client();
    return this.isAdmin && c ? { name: c.name, phone: c.phone } : null;
  });

  /** שם פרטי – לתוויות "התור של רחל" */
  readonly clientFirstName = computed(() => this.client()?.name.split(' ')[0] ?? '');

  /** "התור שלי" ללקוחה, "התור של רחל" למנהלת */
  readonly mineLabel = computed(() => this.isAdmin ? this.i18n.format(this.t().booking.mineOf, { name: this.clientFirstName() }) : this.t().booking.mine);

  /** התור הבא של הלקוחה שנבחרה – לכרטיס בבחירת הלקוחה */
  readonly clientNextAppt = computed(() => {
    const next = this.upcomingMine()[0];
    return next ? `${this.dates.primary(next.startTime)}, ${formatTime(next.startTime)}` : null;
  });

  /** כמה שעות לפני התור עוד אפשר לבטל (מההגדרות, ברירת מחדל 24) */
  readonly cancelHours = computed(() => this.settingsService.settings()?.cancellationDeadlineHours ?? 24);
  readonly eveningMax  = computed(() => this.week()?.eveningMaxDuration ?? this.settingsService.settings()?.eveningMaxDuration ?? null);

  readonly filters: { key: PartFilter; label: string }[] = [
    { key: 'all', label: this.t().booking.filterAll },
    { key: 'Morning', label: this.t().common.morning },
    { key: 'Evening', label: this.t().common.evening }
  ];

  /** תורים פעילים ועתידיים של הלקוחה (במצב מנהלת: של הלקוחה שנבחרה), לפי הסדר */
  private readonly upcomingMine = computed(() => {
    const now = Date.now();
    const source = this.isAdmin ? this.clientAppts() : this.apptService.myAppointments();
    return source
      .filter(a => a.status !== 'Cancelled' && new Date(a.endTime).getTime() > now)
      .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
  });

  /** הימים שיש בהם תור של הלקוחה, לסימון בלוח החודשי */
  readonly mineDates = computed<ReadonlySet<string>>(() =>
    new Set(this.upcomingMine().map(a => toLocalDateStr(new Date(a.startTime)))));

  /** האם יש לפחות שעה אחת בשבוע הזה */
  readonly hasAnyTime = computed(() => this.week()?.days.some(d => d.times.length > 0) ?? false);

  /** השבוע כבר נגמר לקביעת תורים: אין בו אף יום פתוח, ויש בו ימים שעברו או שהרישום אליהם נסגר */
  readonly weekClosed = computed(() => {
    const days = this.week()?.days.filter(d => d.status !== 'Weekend') ?? [];
    return days.length > 0
      && !days.some(d => d.status === 'Open' || d.status === 'Full')
      && days.some(d => d.status === 'Past' || d.status === 'BookingClosed');
  });

  /** מנהלת: "הקרוב ביותר" כבר מופיע בשורת "הקרובים", אין צורך לכתוב אותו פעמיים */
  readonly showNextSuggestion = computed(() => !(this.isAdmin && this.nextTimes().length > 0));

  /** תווית "התור שלי" במקרא החודשי. אצל המנהלת רק כשנבחרה לקוחה */
  readonly mineLegend = computed(() => !this.isAdmin ? this.t().booking.mine : this.client() ? this.mineLabel() : null);

  /** הערות על חריגה ממקסימום בוקר/ערב (פעם אחת מעל הלוח) */
  readonly maxNotes = computed(() => {
    const w = this.week();
    if (!w) return [];
    const notes: string[] = [];
    const morningExceeds = w.days.some(d => d.morningExceedsMax);
    const t = this.t().booking;
    if (morningExceeds)
      notes.push(this.i18n.format(t.morningMax, { max: w.morningMaxDuration }));
    if (w.days.some(d => d.eveningExceedsMax))
      notes.push(this.i18n.format(morningExceeds ? t.eveningMax : t.eveningMaxOnlyMorning, { max: w.eveningMaxDuration }));
    return notes;
  });

  /** הצעה: השבוע של השעה הקרובה ביותר (אם הוא בטווח הניווט) */
  readonly nextSuggestion = computed(() => {
    const w = this.week();
    if (!w?.nextAvailable) return null;
    const next = new Date(w.nextAvailable);
    const offset = weekOffsetOf(next);
    return {
      text: `${this.dates.weekday(next)}, ${this.dates.primary(next)} · ${formatTime(w.nextAvailable)}`,
      offset,
      reachable: offset <= this.MAX_WEEKS
    };
  });

  ngOnInit(): void {
    this.settingsService.load();
    this.destroyRef.onDestroy(() => clearTimeout(this.durationReloadTimer));

    if (this.isAdmin) {
      this.initAdmin();
      return;
    }

    this.waitlist.loadMine();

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
  }

  private onHistoryReady(): void {
    this.historyReady.set(true);
    this.loadMonth(); // הלוח השבועי נבנה ופולט weekBuilt → loadWeek()
    this.loadNextTimes();
  }

  // ─── מנהלת: פתיחה, בחירת לקוחה ──────────────────────────────────────────
  /** מצב מנהלת: הלוח מוצג מיד (אפשר לדפדף לפני שבוחרים לקוחה), ופרמטרים מהקישור נקלטים */
  private initAdmin(): void {
    const params = this.route.snapshot.queryParamMap;

    // ?date=YYYY-MM-DD – פותחים על השבוע של היום הזה ומדגישים אותו
    const dateParam = params.get('date');
    if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
      const [y, m, d] = dateParam.split('-').map(Number);
      const date = new Date(y, m - 1, d);
      const offset = weekOffsetOf(date);
      if (date >= startOfToday() && offset <= this.MAX_WEEKS) {
        this.selectedDate.set(date);
        this.monthAnchor.set(date);
        this.weekOffset.set(offset);
      }
    }

    // ?phone=…&name=… – לקוחה שנבחרה מראש (מדף הלקוחות או מתור ביומן)
    const phone = params.get('phone');
    if (phone) {
      this.clientLoading.set(true);
      this.usersService.getAllClients().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: list => {
          this.usersService.clients.set(list);
          const digits = phone.replace(/\D/g, '');
          const found = list.find(c => c.phoneNumber.replace(/\D/g, '') === digits);
          this.pickClient(found
            ? { id: found.id, name: found.fullName, phone: found.phoneNumber }
            : { id: null, name: params.get('name') ?? '', phone });
        },
        error: () => this.clientLoading.set(false)
      });
    }

    this.onHistoryReady();
  }

  /** בחירת לקוחה: טוענים את ההיסטוריה שלה כדי למלא את המשך ולסמן את התורים שלה */
  pickClient(c: PickedClient): void {
    this.client.set(c);
    this.clientAppts.set([]);
    this.clientSub?.unsubscribe();

    if (!c.id) {
      this.clientLoading.set(false);
      this.previousDuration.set(null);
      return;
    }

    this.clientLoading.set(true);
    this.clientSub = this.usersService.getClientHistory(c.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: h => {
        this.clientAppts.set(h.appointments ?? []);
        const last = [...(h.appointments ?? [])]
          .filter(a => a.status !== 'Cancelled')
          .sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime())[0];
        const prev = last ? clampDuration(last.durationMinutes) : null;
        this.previousDuration.set(prev);
        this.clientLoading.set(false);
        if (prev !== null && prev !== this.duration()) this.useShorterDuration(prev); // מחליף משך וטוען מחדש
      },
      error: () => this.clientLoading.set(false)
    });
  }

  clearClient(): void {
    this.clientSub?.unsubscribe();
    this.client.set(null);
    this.clientAppts.set([]);
    this.previousDuration.set(null);
    this.clientLoading.set(false);
  }

  /** אחרי קביעה: לקוחה חדשה נוצרה בשרת – מושכים את הרשימה כדי לקבל את המזהה, ומרעננים את התורים שלה */
  private refreshAdminClient(): void {
    const c = this.client();
    if (!c) return;
    const digits = c.phone.replace(/\D/g, '');
    this.usersService.getAllClients().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: list => {
        this.usersService.clients.set(list);
        const found = list.find(u => u.phoneNumber.replace(/\D/g, '') === digits);
        if (!found || this.client()?.phone !== c.phone) return;
        this.client.set({ id: found.id, name: found.fullName, phone: found.phoneNumber });
        this.usersService.getClientHistory(found.id).pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({ next: h => this.clientAppts.set(h.appointments ?? []) });
      }
    });
  }

  // ─── מנהלת: השעות הקרובות ────────────────────────────────────────────────
  private loadNextTimes(): void {
    if (!this.isAdmin) return;
    this.nextSub?.unsubscribe();
    this.nextSub = this.apptService.getNextStartTimes(this.duration(), 3)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: list => this.nextTimes.set(list), error: () => this.nextTimes.set([]) });
  }

  nextTimeLabel(t: StartTimeOption): string {
    const d = new Date(t.start);
    const today = startOfToday();
    const diff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - today.getTime()) / DAY_MS);
    const day = diff === 0 ? this.t().common.today : diff === 1 ? this.t().common.tomorrow
      : `${this.dates.weekday(d, 'short')} ${this.dates.primary(d)}`;
    return `${day} ${formatTime(t.start)}`;
  }

  // ─── מנהלת: שעה אחרת ─────────────────────────────────────────────────────
  openManual(): void {
    const base = this.selectedDate() ?? (this.weekStart && this.weekStart > startOfToday() ? this.weekStart : startOfToday());
    this.manualDate.set(toLocalDateStr(base));
    this.manualTime.set('');
    this.manualError.set(null);
    this.manualOpen.set(true);
  }

  submitManual(): void {
    const date = this.manualDate();
    const time = this.manualTime();
    if (!date || !/^\d{2}:\d{2}$/.test(time)) { this.manualError.set(this.t().booking.manualRequired); return; }
    if (Number(time.slice(3)) % 5 !== 0) { this.manualError.set(this.t().booking.manualStep); return; }
    const start = `${date}T${time}:00`;
    if (new Date(start).getTime() <= Date.now()) { this.manualError.set(this.t().booking.manualPast); return; }
    const day = new Date(start).getDay();
    if (day === 5 || day === 6) { this.manualError.set(this.t().booking.manualWeekend); return; }
    if (!this.requireClient()) return;
    this.manualOpen.set(false);
    this.manualPick.set(true);
    this.selectedStart.set(start);
  }

  /** בלי לקוחה אי אפשר לקבוע: מפנים את תשומת הלב לבחירת הלקוחה */
  private requireClient(): boolean {
    if (!this.isAdmin || this.client()) return true;
    this.manualOpen.set(false);
    this.snack.error(this.t().booking.pickClientFirst);
    this.picker?.focusSearch();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return false;
  }

  // ─── Esc: סגירת חלון הפרטים (שאר החלונות מטפלים בעצמם) ──────────────────
  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: Event): void {
    if (event.defaultPrevented) return; // חלון אישור פתוח מעל וטיפל ב-Esc בעצמו
    if (this.detailsAppt()) this.detailsAppt.set(null);
    else if (this.manualOpen()) this.manualOpen.set(false);
    else if (this.waitlistDialog() && !this.waitlistSaving()) this.waitlistDialog.set(null);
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
    this.loadNextTimes();
  }

  /** קביעת תור נוסף. במצב מנהלת: keepClient = לאותה לקוחה, אחרת בוחרים לקוחה מחדש */
  restart(keepClient = true): void {
    if (this.isAdmin && !keepClient) this.clearClient();
    this.bookedSlot.set(null);
    this.selectedDate.set(null);
    // חוזרים לשבוע ולחודש שהיו מוצגים (weekOffset ו-monthAnchor נשמרים), בלי קפיצה אוטומטית לשבוע אחר
    this.autoJumpPending = false;
    this.week.set(null);
    this.expanded.set(new Set());
    this.step.set('pick');
    this.loadMonth(); // הלוח השבועי נבנה מחדש ופולט weekBuilt → loadWeek()
    this.loadNextTimes();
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
        next: res => {
          this.week.set(res);
          this.loading.set(false);
          this.maybeAutoJump();
        },
        error: () => { this.week.set(null); this.loadError.set(true); this.loading.set(false); }
      });
  }

  /** פעם אחת בפתיחה: שבוע שכבר נסגר לא מעניין, מדלגים לשבוע של השעה הקרובה (אלא אם נבחר יום מהקישור) */
  private maybeAutoJump(): void {
    if (!this.autoJumpPending) return;
    this.autoJumpPending = false;
    if (this.selectedDate() || !this.weekClosed()) return;
    const s = this.nextSuggestion();
    if (s?.reachable && s.offset !== this.weekOffset()) this.weekCal?.goToWeek(s.offset);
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
      { part: 'Morning', name: this.t().common.morning, exceeds: day.morningExceedsMax },
      { part: 'Evening', name: this.t().common.evening, exceeds: day.eveningExceedsMax }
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
    const date = this.dates.gregorian(d, { weekday: 'long', day: 'numeric', month: 'long' });
    const base = this.i18n.format(this.t().booking.atTime, { date, time: formatTime(t.start) });
    return t.isRecommended ? this.i18n.format(this.t().booking.recommended, { text: base }) : base;
  }

  // ─── שלב 2→3: אישור והצלחה ───────────────────────────────────────────────
  selectTime(t: StartTimeOption): void {
    if (!this.requireClient()) return;
    this.manualPick.set(false);
    this.selectedStart.set(t.start);
  }

  onBooked(): void {
    const start = this.selectedStart();
    this.selectedStart.set(null);
    this.manualPick.set(false);
    if (start) this.bookedSlot.set({ start, duration: this.duration() });
    this.previousDuration.set(this.duration());
    if (this.isAdmin) this.refreshAdminClient();
    else {
      this.apptService.loadMyAppointments();
      // השרת מחק את הרישומים שלה לרשימת ההמתנה של היום שבו קבעה
      this.waitlist.loadMine();
    }
    this.step.set('success');
  }

  /** מנהלת: מעבר ליומן, לשבוע של התור שנקבע */
  goToCalendar(): void {
    const slot = this.bookedSlot();
    this.router.navigate(['/admin/calendar'], { queryParams: slot ? { date: slot.start.substring(0, 10) } : {} });
  }

  onSlotTaken(): void {
    this.selectedStart.set(null);
    this.manualPick.set(false);
    this.snack.error(this.t().booking.slotTaken);
    this.reloadAll();
  }

  // ─── התור שלי: פרטים וביטול ──────────────────────────────────────────────
  openDetails(appt: AppointmentResponse): void {
    this.detailsAppt.set(appt);
  }

  /** הלקוחה – עד cancelHours שעות לפני התור; המנהלת – כל עוד התור לא התחיל */
  canCancel(appt: AppointmentResponse): boolean {
    const msLeft = new Date(appt.startTime).getTime() - Date.now();
    return this.isAdmin ? msLeft > 0 : msLeft > this.cancelHours() * 60 * 60 * 1000;
  }

  askCancel(appt: AppointmentResponse): void {
    this.detailsAppt.set(null);
    this.confirmAppt.set(appt);
  }

  /** notifyWaitlist: מנהלת בוחרת בחלון; ללקוחה תמיד true */
  confirmCancel(notifyWaitlist: boolean): void {
    const appt = this.confirmAppt();
    if (!appt) return;
    performCancel(
      this.apptService.cancel(appt.id, notifyWaitlist),
      this.cancelling,
      () => {
        this.snack.success(this.t().booking.cancelled);
        this.confirmAppt.set(null);
        const markCancelled = (list: AppointmentResponse[]) =>
          list.map(a => a.id === appt.id ? { ...a, status: 'Cancelled' as const } : a);
        if (this.isAdmin) this.clientAppts.update(markCancelled);
        else this.apptService.myAppointments.update(markCancelled);
        this.reloadAll();
      },
      err => this.snack.error(this.i18n.errorText(err, this.t().booking.cancelFailed)),
      this.destroyRef
    );
  }

  // ─── רשימת ההמתנה (לקוחה) ────────────────────────────────────────────────
  /** חלקי היום של יום בשבוע המוצג: האם יש בהם מקום, האם אפשר להירשם, והרישום הקיים */
  private waitlistPartOptions(index: number, date: Date): WaitlistPartOption[] {
    const day = this.dayData(index);
    const w = this.week();
    if (this.isAdmin || !day || !w) return [];
    const open = day.status === 'Open' || day.status === 'Full' || day.status === 'NoShifts';
    const entries = this.waitlistByDay().get(toLocalDateStr(date)) ?? [];
    // המקום נבדק לכל חלק יום בנפרד (לקוחה שיכולה רק בערב צריכה את הערב גם כשהבוקר פנוי).
    // תור קיים נבדק לכל היום: מי שכבר קבעה ביום הזה לא צריכה עוד תור באותו יום
    const hasAppt = this.mineOn(date).length > 0;
    const parts: { part: DayPart; name: string; max: number }[] = [
      { part: 'Morning', name: this.t().common.morning, max: w.morningMaxDuration },
      { part: 'Evening', name: this.t().common.evening, max: w.eveningMaxDuration }
    ];
    return parts.map(p => {
      const hasRoom = day.times.some(t => t.part === p.part);
      const joined = entries.find(e => e.part === p.part) ?? null;
      return {
        part: p.part,
        name: p.name,
        joined,
        hasRoom,
        hasAppt,
        canJoin: open && !hasRoom && !hasAppt && !joined && this.duration() <= p.max
      };
    });
  }

  /** תחתית עמודת יום: תג "ברשימת ההמתנה" ו/או קישור להרשמה. null = לא מציגים כלום */
  waitlistDay(index: number, date: Date): WaitlistDayView | null {
    const options = this.waitlistPartOptions(index, date);
    const wl = this.t().waitlist;
    const joined = options.filter(o => o.joined).map(o => o.part);
    const joinedLabel = joined.length === 0 ? null
      : joined.length > 1 ? wl.onListBoth
      : joined[0] === 'Evening' ? wl.onListEvening : wl.onListMorning;
    // הקישור מתחשב בסינון: מי שבחרה "ערב" לא תקבל הצעה לבוקר
    const filter = this.filter();
    const joinable = options.filter(o => o.canJoin && (filter === 'all' || filter === o.part)).map(o => o.part);
    // קישור אחד ביום. כששני החלקים ריקים, הבחירה ביניהם נעשית בחלון
    const joinLabel = joinable.length === 0 ? null
      : joinable.length > 1 ? wl.notifyMe
      : joinable[0] === 'Evening' ? wl.notifyMeEvening : wl.notifyMeMorning;
    return joinedLabel || joinLabel ? { joinedLabel, joinLabel } : null;
  }

  openWaitlist(index: number, date: Date): void {
    const options = this.waitlistPartOptions(index, date);
    const joinable = options.filter(o => o.canJoin).map(o => o.part);
    // לפי הסינון: אם בחרה "ערב", מסמנים מראש רק את הערב
    const filter = this.filter();
    const preset = filter === 'all' ? joinable : joinable.filter(p => p === filter);
    this.waitlistPicked.set(new Set(preset.length ? preset : joinable));
    this.waitlistDialog.set({ index, date });
  }

  toggleWaitlistPart(part: DayPart): void {
    this.waitlistPicked.update(set => {
      const next = new Set(set);
      if (next.has(part)) next.delete(part); else next.add(part);
      return next;
    });
  }

  /** נרשמת לכל חלקי היום שסומנו, עם המשך הנוכחי */
  joinWaitlist(): void {
    const open = this.waitlistDialog();
    if (!open || this.waitlistSaving()) return;
    const parts = this.waitlistOptions().filter(o => o.canJoin && this.waitlistPicked().has(o.part)).map(o => o.part);
    if (parts.length === 0) return;

    const date = toLocalDateStr(open.date);
    this.waitlistSaving.set(true);
    forkJoin(parts.map(part => this.waitlist.join({ date, part, durationMinutes: this.duration() })))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.waitlistSaving.set(false);
          this.waitlistDialog.set(null);
          this.snack.success(this.t().waitlist.joined);
        },
        error: err => {
          this.waitlistSaving.set(false);
          // ייתכן שחלק מההרשמות הצליחו (למשל בוקר כן וערב לא): מרעננים כדי להציג את המצב האמיתי
          this.waitlist.loadMine();
          this.snack.error(this.i18n.errorText(err, this.t().waitlist.joinFailed));
        }
      });
  }

  leaveWaitlist(entry: WaitlistEntryResponse): void {
    this.waitlistLeavingId.set(entry.id);
    this.waitlist.leave(entry.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.waitlistLeavingId.set(null); this.snack.success(this.t().waitlist.left); },
      error: err => { this.waitlistLeavingId.set(null); this.snack.error(this.i18n.errorText(err, this.t().waitlist.leaveFailed)); }
    });
  }

  // ─── עזרי תצוגה ──────────────────────────────────────────────────────────
  timeRange(start: string, minutes: number): string {
    const end = new Date(new Date(start).getTime() + minutes * 60_000);
    return `${formatTime(start)} – ${formatTime(toLocalISOStr(end))}`;
  }

  /** "30 דקות" / "30 min" */
  minutesText(minutes: number): string {
    return this.i18n.format(this.t().common.minutes, { count: minutes });
  }
}

/** השבוע שנפתח כברירת מחדל: בשישי ובשבת – השבוע הבא, כי ימי העבודה (ראשון–חמישי) כבר עברו */
function firstWeekOffset(): number {
  return new Date().getDay() >= 5 ? 1 : 0;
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
