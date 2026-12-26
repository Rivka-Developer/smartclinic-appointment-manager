// src/app/features/admin/home/admin-home.component.ts
// ─────────────────────────────────────────────────────────────────────────────
// דף הבית של המנהלת (Admin Home Page).
//
// מציג:
//   1. ברכה קצרה עם התאריך העברי והלועזי של היום
//   2. התורים של היום: שעה, שם, טלפון ללחיצה. תור שנגמר מעומעם, התור הבא מודגש
//   3. מספרים מהירים: תורים מחר, תורים השבוע, הצעות העברה פעילות
//   4. כרטיסי ניווט מהיר
//
// שתי קריאות: התורים מתחילת השבוע עד סופו (או עד מחר, אם מחר כבר בשבוע הבא),
// והצעות ההעברה הפעילות.
// ─────────────────────────────────────────────────────────────────────────────

import { Component, ChangeDetectionStrategy, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { AppointmentsService } from '../../../core/services/appointments.service';
import { SwapOffersService } from '../../../core/services/swap-offers.service';
import { HebrewCalendarService } from '../../../core/services/hebrew-calendar.service';
import { AppointmentResponse } from '../../../core/models';
import { formatTime, toLocalISOStr } from '../../../core/utils/calendar.utils';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { SpinnerComponent } from '../../../shared/components/spinner/spinner.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-admin-home',
  standalone: true,
  imports: [RouterLink, IconComponent, SpinnerComponent],
  templateUrl: './admin-home.component.html',
  styleUrls: ['./admin-home.component.css']
})
export class AdminHomeComponent implements OnInit {
  private apptService  = inject(AppointmentsService);
  private swapService  = inject(SwapOffersService);
  private destroyRef   = inject(DestroyRef);
  readonly hebrewCalendar = inject(HebrewCalendarService);

  /** Signal לקריאה בלבד של פרטי המנהלת המחוברת */
  user = inject(AuthService).user;

  private readonly today    = startOfDay(new Date());
  private readonly tomorrow = addDays(this.today, 1);
  private readonly weekEnd  = addDays(this.today, 6 - this.today.getDay()); // שבת

  readonly hebrewToday = this.hebrewCalendar.formatDate(this.today);
  readonly gregorianToday = this.today.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' });

  loading = signal(true);
  failed  = signal(false);
  private appts = signal<AppointmentResponse[]>([]);
  /** "עכשיו" – לסימון תורים שנגמרו ושל התור הבא. מתעדכן בכל טעינה */
  private now = signal(Date.now());

  readonly todayAppts = computed(() => this.appts()
    .filter(a => sameDay(new Date(a.startTime), this.today))
    .sort((a, b) => a.startTime.localeCompare(b.startTime)));

  /** מזהה התור הבא היום (הראשון שעוד לא נגמר) */
  readonly nextApptId = computed(() =>
    this.todayAppts().find(a => new Date(a.endTime).getTime() > this.now())?.id ?? null);

  readonly tomorrowCount = computed(() =>
    this.appts().filter(a => sameDay(new Date(a.startTime), this.tomorrow)).length);

  /** תורים מהיום ועד סוף השבוע (כולל היום) */
  readonly restOfWeekCount = computed(() => this.appts().filter(a => {
    const d = startOfDay(new Date(a.startTime));
    return d >= this.today && d <= this.weekEnd;
  }).length);

  readonly activeSwaps = computed(() => this.swapService.adminOffers().filter(o => o.status === 'Active').length);
  readonly swapsLoading = this.swapService.adminLoading;

  ngOnInit(): void {
    this.load();
    this.swapService.loadAdminOffers('Active');
  }

  load(): void {
    const end = this.tomorrow > this.weekEnd ? this.tomorrow : this.weekEnd;
    this.loading.set(true);
    this.failed.set(false);
    this.apptService.getAdminCalendar(this.today, end).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: appts => {
        this.appts.set(appts.filter(a => a.status !== 'Cancelled'));
        this.now.set(Date.now());
        this.loading.set(false);
      },
      error: () => { this.loading.set(false); this.failed.set(true); }
    });
  }

  isOver(a: AppointmentResponse): boolean {
    return new Date(a.endTime).getTime() <= this.now();
  }

  apptRange(a: AppointmentResponse): string {
    return `${formatTime(a.startTime)}–${formatTime(a.endTime)}`;
  }

  /** תאריך היום לקישור ליומן (?date=) */
  readonly todayParam = toLocalISOStr(this.today).substring(0, 10);
  readonly tomorrowParam = toLocalISOStr(this.tomorrow).substring(0, 10);
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

function sameDay(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}
