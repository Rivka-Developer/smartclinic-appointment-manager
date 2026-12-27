// src/app/features/client/home/client-home.component.ts
// ─────────────────────────────────────────────────────────────────────────────
// דף הבית של הלקוחה (Client Home Page).
//
// מציג:
//   1. Hero banner עם ברכה אישית והתור הבא של הלקוחה (או קישור לקביעת תור)
//   2. כרטיסי ניווט מהיר: "קביעת תור חדש", "התורים שלי", "תורים פנויים"
//   3. קטע "איך זה עובד?" עם 3 שלבים הסבר
//
// קבצים:
//   client-home.component.html – תבנית דף הבית
//   client-home.component.css  – עיצוב עמוד הבית
//
// דף זה הוא נקודת הכניסה לכל לקוחה לאחר כניסה למערכת.
// בקשה אחת לשרת: היסטוריית התורים, כדי למצוא את התור הבא.
// ─────────────────────────────────────────────────────────────────────────────

import { Component, DestroyRef, OnInit, computed, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { AppointmentsService } from '../../../core/services/appointments.service';
import { SettingsService } from '../../../core/services/settings.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { DateDisplayService } from '../../../core/i18n/date-display.service';
import { formatTime } from '../../../core/utils/calendar.utils';
import { AnnouncementsBannerComponent } from '../../../shared/components/announcements-banner/announcements-banner.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-client-home',
  standalone: true,
  imports: [RouterLink, AnnouncementsBannerComponent],
  templateUrl: './client-home.component.html',
  styleUrls: ['./client-home.component.css']
})
export class ClientHomeComponent implements OnInit {
  private apptService     = inject(AppointmentsService);
  private settingsService = inject(SettingsService);
  private dates           = inject(DateDisplayService);
  readonly i18n           = inject(I18nService);
  readonly t              = this.i18n.t;
  private destroyRef      = inject(DestroyRef);

  /**
   * Signal לקריאה בלבד של פרטי המשתמשת המחוברת.
   * משמש להצגת שם המשתמשת ב-hero: {{ user()?.fullName }}
   */
  user = inject(AuthService).user;

  /** ההיסטוריה נטענה (או נכשלה). עד אז לא מציגים "אין לך תורים", כדי שלא יהבהב */
  readonly loaded = signal(false);

  /** כמה שעות לפני התור עוד אפשר לבטל (מההגדרות, ברירת מחדל 24) */
  readonly cancelHours = computed(() => this.settingsService.settings()?.cancellationDeadlineHours ?? 24);

  /** התור הקרוב שלא בוטל ועוד לא נגמר, מוכן לתצוגה */
  readonly nextAppt = computed(() => {
    const now = Date.now();
    const next = this.apptService.myAppointments()
      .filter(a => a.status !== 'Cancelled' && new Date(a.endTime).getTime() > now)
      .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())[0];
    if (!next) return null;
    return {
      weekday: this.dates.weekday(next.startTime),
      date: this.dates.primary(next.startTime),
      time: formatTime(next.startTime),
      duration: this.i18n.format(this.t().common.minutes, { count: next.durationMinutes })
    };
  });

  ngOnInit(): void {
    this.settingsService.load();
    this.apptService.getMyHistory().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: list => { this.apptService.myAppointments.set(list); this.loaded.set(true); },
      error: () => this.loaded.set(true)
    });
  }
}
