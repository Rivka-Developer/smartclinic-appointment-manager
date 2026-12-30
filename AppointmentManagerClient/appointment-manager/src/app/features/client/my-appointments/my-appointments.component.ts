// src/app/features/client/my-appointments/my-appointments.component.ts
// דף "התורים שלי" של הלקוחה.
//
// מציג את התורים הקרובים, ומתחתם היסטוריה מתקפלת.
// כפתור ביטול מוצג כל עוד לא עבר זמן הביטול שבהגדרות המערכת.
// תורים שלא ניתן לבטל — כפתור "לא יכולה להגיע? פרסמי" שפותח דיאלוג אישור כללים.
// בסוף הדף: הרישומים שלה לרשימת ההמתנה, עם הסרה.

import { Component, DestroyRef, inject, signal, OnInit, ChangeDetectionStrategy, computed } from '@angular/core';
import { DatePipe, NgClass, NgTemplateOutlet } from '@angular/common';
import { I18nService } from '../../../core/i18n/i18n.service';
import { DateDisplayService } from '../../../core/i18n/date-display.service';
import { Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AppointmentsService } from '../../../core/services/appointments.service';
import { SwapOffersService } from '../../../core/services/swap-offers.service';
import { SnackService } from '../../../core/services/snack.service';
import { SpinnerComponent } from '../../../shared/components/spinner/spinner.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { CancelConfirmDialogComponent } from '../../../shared/components/cancel-confirm-dialog/cancel-confirm-dialog.component';
import { AddToCalendarComponent } from '../../../shared/components/add-to-calendar/add-to-calendar.component';
import { PublishConfirmDialogComponent } from '../../../shared/components/publish-confirm-dialog/publish-confirm-dialog.component';
import { AppointmentResponse, SwapOfferResponse, WAITLIST_MAX_EMAILS, WaitlistEntryResponse } from '../../../core/models';
import { HebrewCalendarService } from '../../../core/services/hebrew-calendar.service';
import { SettingsService } from '../../../core/services/settings.service';
import { WaitlistService } from '../../../core/services/waitlist.service';
import { statusClass, statusLabel } from '../../../core/utils/appointment-status.utils';
import { performCancel } from '../../../core/utils/signal.utils';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-my-appointments',
  standalone: true,
  imports: [
    DatePipe, NgClass, NgTemplateOutlet,
    SpinnerComponent, EmptyStateComponent, IconComponent,
    CancelConfirmDialogComponent, PublishConfirmDialogComponent, AddToCalendarComponent
  ],
  templateUrl: './my-appointments.component.html',
  styleUrls: ['./my-appointments.component.scss']
})
export class MyAppointmentsComponent implements OnInit {
  readonly apptService    = inject(AppointmentsService);
  readonly router         = inject(Router);
  private snack           = inject(SnackService);
  private swapService     = inject(SwapOffersService);
  readonly hebrewCalendar = inject(HebrewCalendarService);
  readonly dates          = inject(DateDisplayService);
  readonly i18n           = inject(I18nService);
  readonly t              = this.i18n.t;
  private settingsService = inject(SettingsService);
  private destroyRef      = inject(DestroyRef);
  readonly waitlist       = inject(WaitlistService);

  /** הרישום שההסרה שלו באמצע (כדי להשבית את הכפתור שלו) */
  readonly leavingId = signal<string | null>(null);

  /** הרישומים לרשימת ההמתנה, לפי יום ואז בוקר לפני ערב */
  readonly waitlistEntries = computed(() =>
    [...this.waitlist.mine()].sort((a, b) =>
      a.date.localeCompare(b.date) || (a.part === b.part ? 0 : a.part === 'Morning' ? -1 : 1))
  );

  /** התור שממתין לאישור ביטול */
  confirmAppt = signal<AppointmentResponse | null>(null);
  cancelling  = signal(false);

  /** התור שממתין לאישור פרסום כתור פנוי */
  publishAppt  = signal<AppointmentResponse | null>(null);
  publishing   = signal(false);

  cancellingOffer = signal(false);

  readonly appointments = computed(() =>
    this.apptService.myAppointments().filter(a => a.status !== 'Cancelled')
  );

  /** תורים שעוד לא הסתיימו – מהקרוב לרחוק */
  readonly upcoming = computed(() =>
    this.appointments()
      .filter(a => !this.isPast(a))
      .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
  );

  /** תורים שהסתיימו – מהאחרון לראשון */
  readonly history = computed(() =>
    this.appointments()
      .filter(a => this.isPast(a))
      .sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime())
  );

  /** ההיסטוריה מקופלת כברירת מחדל, כדי שהתור הבא יופיע ראשון */
  showHistory = signal(false);

  /** כמה שעות לפני התור עוד אפשר לבטל – מהגדרות המערכת */
  readonly cancelHours = computed(() => this.settingsService.settings()?.cancellationDeadlineHours ?? 24);

  /** מיפוי appointmentId → הצעה פעילה, לזיהוי תורים שכבר פורסמו */
  readonly activeOfferByAppointmentId = computed(() => {
    const map = new Map<string, SwapOfferResponse>();
    for (const offer of this.swapService.activeOffers()) {
      map.set(offer.appointmentId, offer);
    }
    return map;
  });

  getActiveOffer(appt: AppointmentResponse): SwapOfferResponse | undefined {
    return this.activeOfferByAppointmentId().get(appt.id);
  }

  ngOnInit(): void {
    this.apptService.loadMyAppointments();
    this.swapService.loadActiveOffers();
    this.settingsService.load();
    this.waitlist.loadMine();
  }

  isPast(appt: AppointmentResponse): boolean {
    return new Date(appt.endTime).getTime() < Date.now();
  }

  canCancel(appt: AppointmentResponse): boolean {
    return new Date(appt.startTime).getTime() - Date.now() > this.cancelHours() * 60 * 60 * 1000;
  }

  cancel(appt: AppointmentResponse): void {
    this.confirmAppt.set(appt);
  }

  confirmCancel(): void {
    const appt = this.confirmAppt();
    if (!appt) return;
    performCancel(
      this.apptService.cancel(appt.id),
      this.cancelling,
      () => { this.snack.success(this.t().booking.cancelled); this.confirmAppt.set(null); this.apptService.loadMyAppointments(); },
      err => this.snack.error(this.i18n.errorText(err, this.t().booking.cancelFailed)),
      this.destroyRef
    );
  }

  /** פותח דיאלוג אישור כללי הפרסום */
  openPublishDialog(appt: AppointmentResponse): void {
    this.publishAppt.set(appt);
  }

  /** נקרא לאחר אישור הדיאלוג — שולח את ההצעה לשרת */
  confirmPublish(): void {
    const appt = this.publishAppt();
    if (!appt) return;

    this.publishing.set(true);
    this.swapService.createOffer({ appointmentId: appt.id })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.publishing.set(false);
          this.publishAppt.set(null);
          this.swapService.loadActiveOffers();
          this.snack.success(this.t().myAppointments.published);
        },
        error: (err) => {
          this.publishing.set(false);
          this.snack.error(this.i18n.errorText(err, this.t().myAppointments.publishFailed));
        }
      });
  }

  /** ביטול פרסום תור — מבטל את ה-offer הפעיל */
  cancelPublish(offerId: string): void {
    this.cancellingOffer.set(true);
    this.swapService.cancelOffer(offerId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.cancellingOffer.set(false);
          this.snack.success(this.t().myAppointments.unpublished);
          this.swapService.loadActiveOffers();
        },
        error: err => {
          this.cancellingOffer.set(false);
          this.snack.error(this.i18n.errorText(err, this.t().myAppointments.unpublishFailed));
        }
      });
  }

  // ─── רשימת ההמתנה ─────────────────────────────────────────────────────────
  leaveWaitlist(entry: WaitlistEntryResponse): void {
    this.leavingId.set(entry.id);
    this.waitlist.leave(entry.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.leavingId.set(null); this.snack.success(this.t().waitlist.left); },
      error: err => { this.leavingId.set(null); this.snack.error(this.i18n.errorText(err, this.t().waitlist.leaveFailed)); }
    });
  }

  /** "נשלח לך מייל אחד" / "נשלחו 3 מיילים (המקסימום)" / ריק */
  emailsText(entry: WaitlistEntryResponse): string {
    const w = this.t().waitlist;
    if (entry.emailsSent <= 0) return '';
    if (entry.emailsSent >= WAITLIST_MAX_EMAILS) return this.i18n.format(w.emailsMax, { count: entry.emailsSent });
    return entry.emailsSent === 1 ? w.emailsOne : this.i18n.format(w.emailsMany, { count: entry.emailsSent });
  }

  holidays(isoStr: string): string[] {
    return this.hebrewCalendar.getDayHolidays(new Date(isoStr));
  }

  readonly statusClass = statusClass;
  readonly statusLabel = statusLabel;
}
