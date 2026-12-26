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
import { HebrewCalendarService } from '../../../../core/services/hebrew-calendar.service';
import { IconComponent } from '../../../../shared/components/icon/icon.component';
import { formatTime, toLocalISOStr } from '../../../../core/utils/calendar.utils';

/** קודי שגיאה שמשמעותם "השעה כבר לא פנויה" */
const SLOT_TAKEN_CODES = new Set(['Appointment.NoSlot', 'Appointment.SmallGap', 'Concurrency.Conflict']);

/** הודעות לשאר השגיאות */
const ERROR_MESSAGES: Record<string, string> = {
  'Appointment.TooLong':         'משך התור ארוך מהמותר בשעה הזו.',
  'Appointment.PastDate':        'השעה שנבחרה כבר עברה.',
  'Appointment.LateNightCutoff': 'הרישום ליום הזה כבר נסגר. לפרטים פני למרפאה.',
  'Appointment.WeekendNotAllowed': 'לא ניתן לקבוע תורים בשישי ובשבת.',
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
  private hebrewCalendar = inject(HebrewCalendarService);
  private destroyRef     = inject(DestroyRef);

  readonly booking = signal(false);
  readonly error   = signal<string | null>(null);

  private readonly startDate = computed(() => new Date(this.start()));

  readonly hebrewDate = computed(() => this.hebrewCalendar.formatDate(this.startDate()));
  readonly gregorianDate = computed(() =>
    this.startDate().toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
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
          this.error.set(err.error?.detail ?? 'לקוחה עם מספר הטלפון הזה נוצרה זה עתה. נסי לקבוע שוב.');
          return;
        }
        if ((code && SLOT_TAKEN_CODES.has(code)) || err.status === 409) {
          // שעה שהוקלדה ידנית לא "נתפסה" – פשוט אין בה מקום למשך הזה
          if (this.manual()) {
            this.error.set(`אין מקום לתור של ${this.durationMinutes()} דקות בשעה הזו. נסי שעה אחרת או משך קצר יותר.`);
            return;
          }
          this.taken.emit();
          return;
        }
        if (err.status === 429) {
          this.error.set('נשלחו יותר מדי בקשות. נסי שוב בעוד דקה.');
          return;
        }
        this.error.set((code && ERROR_MESSAGES[code]) ?? 'שגיאה בקביעת התור. נסי שוב.');
      }
    });
  }
}
