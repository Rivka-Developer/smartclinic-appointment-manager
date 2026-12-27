// src/app/features/client/new-appointment/booking-confirm-dialog/booking-confirm-dialog.component.ts
// ─────────────────────────────────────────────────────────────────────────────
// חלון אישור תור: תאריך עברי ולועזי, שעה ומשך, וכפתור "קביעת התור".
// משמש גם את הלקוחה וגם את המנהלת (כשמועבר client – התור נקבע עבורה).
//
// start            – שעת ההתחלה שנבחרה (ISO מקומי, בלי אזור זמן)
// durationMinutes  – משך התור
// cancelHours      – כמה שעות לפני התור עוד אפשר לבטל (להצגה)
// client           – מנהלת: הלקוחה שעבורה קובעים (שם וטלפון). בלי client – הלקוחה המחוברת קובעת לעצמה
// manual           – שעה שהמנהלת הקלידה בעצמה: אם היא לא פנויה מציגים הודעה בחלון, במקום "נתפסה"
// booked           – נפלט אחרי שהתור נקבע
// taken            – נפלט כשהשעה כבר לא פנויה (נתפסה בינתיים) – ההורה טוען מחדש את השבוע
// closed           – נפלט בסגירה (ביטול, לחיצה מחוץ לחלון או Esc)
// ─────────────────────────────────────────────────────────────────────────────

import { Component, ChangeDetectionStrategy, DestroyRef, HostListener, computed, inject, input, output, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AppointmentsService } from '../../../../core/services/appointments.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { DateDisplayService } from '../../../../core/i18n/date-display.service';
import { Dictionary } from '../../../../core/i18n/he';
import { IconComponent } from '../../../../shared/components/icon/icon.component';
import { formatTime, toLocalISOStr } from '../../../../core/utils/calendar.utils';

/** קודי שגיאה שמשמעותם "השעה כבר לא פנויה" */
const SLOT_TAKEN_CODES = new Set(['Appointment.NoSlot', 'Appointment.SmallGap', 'Concurrency.Conflict']);

/** הודעות לשאר השגיאות – מפתח במילון bookingConfirm לפי קוד */
const ERROR_KEYS: Record<string, keyof Dictionary['bookingConfirm']> = {
  'Appointment.TooLong':           'tooLong',
  'Appointment.PastDate':          'pastDate',
  'Appointment.LateNightCutoff':   'lateNight',
  'Appointment.WeekendNotAllowed': 'weekend',
};

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-booking-confirm-dialog',
  standalone: true,
  imports: [IconComponent],
  templateUrl: './booking-confirm-dialog.component.html',
  styleUrls: ['./booking-confirm-dialog.component.css']
})
export class BookingConfirmDialogComponent {
  readonly start           = input.required<string>();
  readonly durationMinutes = input.required<number>();
  readonly cancelHours     = input(24);
  readonly client          = input<{ name: string; phone: string } | null>(null);
  readonly manual          = input(false);

  readonly booked = output<void>();
  readonly taken  = output<void>();
  readonly closed = output<void>();

  private apptService    = inject(AppointmentsService);
  private dates          = inject(DateDisplayService);
  readonly i18n          = inject(I18nService);
  readonly t             = this.i18n.t;
  private destroyRef     = inject(DestroyRef);

  readonly booking = signal(false);
  readonly error   = signal<string | null>(null);

  private readonly startDate = computed(() => new Date(this.start()));

  /** בעברית: התאריך העברי גדול והלועזי קטן. באנגלית: הפוך */
  readonly mainDate = computed(() => this.dates.primaryLong(this.startDate()));
  readonly subDate  = computed(() => this.dates.secondaryLong(this.startDate()));
  readonly timeRange = computed(() => {
    const end = new Date(this.startDate().getTime() + this.durationMinutes() * 60_000);
    return `${formatTime(this.start())} – ${formatTime(toLocalISOStr(end))}`;
  });

  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: Event): void {
    event.preventDefault(); // מסמן לחלון שמתחת שה-Esc כבר טופל
    if (!this.booking()) this.closed.emit();
  }

  close(): void {
    if (!this.booking()) this.closed.emit();
  }

  book(): void {
    if (this.booking()) return;
    this.booking.set(true);
    this.error.set(null);

    const client = this.client();
    const req = {
      startTime: toLocalISOStr(this.startDate()),
      durationMinutes: this.durationMinutes(),
      clientName: client?.name ?? '',
      clientPhone: client?.phone ?? ''
    };
    const api$ = client ? this.apptService.bookForClient(req) : this.apptService.book(req);

    api$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.booking.set(false);
        this.booked.emit();
      },
      error: (err: HttpErrorResponse) => {
        this.booking.set(false);
        const code: string | undefined = err.error?.code ?? err.error?.errors?.code?.[0];
        if (code === 'User.PhoneExists') {
          this.error.set(this.i18n.errorText(err, this.t().bookingConfirm.phoneJustCreated));
          return;
        }
        if ((code && SLOT_TAKEN_CODES.has(code)) || err.status === 409) {
          // שעה שהוקלדה ידנית לא "נתפסה" – פשוט אין בה מקום למשך הזה
          if (this.manual()) {
            this.error.set(this.i18n.format(this.t().bookingConfirm.noRoomManual, { minutes: this.durationMinutes() }));
            return;
          }
          this.taken.emit();
          return;
        }
        if (err.status === 429) {
          this.error.set(this.t().bookingConfirm.rateLimit);
          return;
        }
        const key = code ? ERROR_KEYS[code] : undefined;
        this.error.set(this.t().bookingConfirm[key ?? 'failed']);
      }
    });
  }
}
