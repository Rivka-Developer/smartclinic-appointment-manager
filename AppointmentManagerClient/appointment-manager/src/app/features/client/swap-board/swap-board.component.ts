// src/app/features/client/swap-board/swap-board.component.ts
// לוח העברת תורים — מציג הצעות פעילות בתוך 24 שעות.
// לקוחות יכולות לקחת תור של אחרת, או לבטל הצעה שפרסמו.

import {
  Component, OnInit, ChangeDetectionStrategy,
  inject, signal, computed, DestroyRef
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { SwapOffersService } from '../../../core/services/swap-offers.service';
import { AppointmentsService } from '../../../core/services/appointments.service';
import { AuthService } from '../../../core/services/auth.service';
import { SnackService } from '../../../core/services/snack.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { DateDisplayService } from '../../../core/i18n/date-display.service';
import { formatTime } from '../../../core/utils/calendar.utils';
import { SpinnerComponent } from '../../../shared/components/spinner/spinner.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { SwapOfferResponse } from '../../../core/models';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SwapAcceptDialogComponent } from '../../../shared/components/swap-accept-dialog/swap-accept-dialog.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-swap-board',
  standalone: true,
  imports: [SpinnerComponent, EmptyStateComponent, IconComponent, SwapAcceptDialogComponent],
  templateUrl: './swap-board.component.html',
  styleUrls: ['./swap-board.component.css']
})
export class SwapBoardComponent implements OnInit {
  readonly swapService     = inject(SwapOffersService);
  readonly apptService     = inject(AppointmentsService);
  readonly dates           = inject(DateDisplayService);
  readonly i18n            = inject(I18nService);
  readonly t               = this.i18n.t;
  private  auth            = inject(AuthService);
  private  snack           = inject(SnackService);
  private  route           = inject(ActivatedRoute);
  readonly router          = inject(Router);
  private  destroyRef      = inject(DestroyRef);

  /** מזהי התורים של הלקוחה המחוברת — לזיהוי הצעות שהיא עצמה פרסמה */
  readonly myAppointmentIds = computed(() =>
    new Set(this.apptService.myAppointments().map(a => a.id))
  );

  /** האם ה-offer שייך ללקוחה המחוברת */
  isOwnOffer(offer: SwapOfferResponse): boolean {
    return this.myAppointmentIds().has(offer.appointmentId);
  }

  /** שם הלקוחה המחוברת */
  private get currentUserName(): string | undefined {
    return this.auth.user()?.fullName;
  }

  accepting    = signal<string | null>(null);
  cancelling   = signal<string | null>(null);
  pendingOffer = signal<SwapOfferResponse | null>(null);

  ngOnInit(): void {
    this.swapService.loadActiveOffers();
    this.apptService.loadMyAppointments();

    // queryParam ?post=<appointmentId> — מגיע מדף "התורים שלי"
    // (תשתית לשיפור עתידי: פתיחת dialog אוטומטי לפרסום הצעה)
    this.route.queryParams
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(params => {
        if (params['post']) {
          this.postOffer(params['post']);
        }
      });
  }

  /** פרסם הצעה (נקרא גם דרך queryParam) */
  postOffer(appointmentId: string): void {
    this.swapService.createOffer({ appointmentId })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.snack.success(this.t().swapBoard.posted);
          this.swapService.loadActiveOffers();
        },
        error: (err) => {
          this.snack.error(this.i18n.errorText(err, this.t().swapBoard.postFailed));
        }
      });
  }

  accept(offer: SwapOfferResponse): void {
    this.pendingOffer.set(offer);
  }

  confirmAccept(): void {
    const offer = this.pendingOffer();
    if (!offer) return;
    this.pendingOffer.set(null);
    this.accepting.set(offer.id);
    this.swapService.acceptOffer(offer.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.accepting.set(null);
          this.snack.success(this.t().swapBoard.taken);
          this.swapService.loadActiveOffers();
          this.apptService.loadMyAppointments();
        },
        error: (err) => {
          this.accepting.set(null);
          this.snack.error(this.i18n.errorText(err, this.t().swapBoard.takeFailed));
        }
      });
  }

  cancelOffer(offer: SwapOfferResponse): void {
    this.cancelling.set(offer.id);
    this.swapService.cancelOffer(offer.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.cancelling.set(null);
          this.snack.success(this.t().swapBoard.offerCancelled);
          this.swapService.loadActiveOffers();
        },
        error: err => {
          this.cancelling.set(null);
          this.snack.error(this.i18n.errorText(err, this.t().swapBoard.cancelFailed));
        }
      });
  }

  readonly formatTime = formatTime;

  getDayOfWeek(iso: string): string {
    return this.i18n.format(this.t().swapBoard.dayOfWeek, { day: this.t().common.dayNames[new Date(iso).getDay()] });
  }

  getRelativeDay(iso: string): string {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const d = new Date(iso); d.setHours(0, 0, 0, 0);
    const diff = Math.round((d.getTime() - today.getTime()) / 86_400_000);
    if (diff === 0) return this.t().common.today;
    if (diff === 1) return this.t().common.tomorrow;
    if (diff === 2) return this.t().swapBoard.dayAfterTomorrow;
    return '';
  }

  getEndTime(iso: string, duration: number): string {
    const end = new Date(new Date(iso).getTime() + duration * 60_000);
    return `${String(end.getHours()).padStart(2, '0')}:${String(end.getMinutes()).padStart(2, '0')}`;
  }

  getDurationLabel(minutes: number): string {
    const t = this.t().swapBoard;
    if (minutes === 30)  return t.halfHour;
    if (minutes === 60)  return t.hour;
    if (minutes === 90)  return t.hourAndHalf;
    if (minutes === 120) return t.twoHours;
    return this.i18n.format(this.t().common.minutes, { count: minutes });
  }
}
