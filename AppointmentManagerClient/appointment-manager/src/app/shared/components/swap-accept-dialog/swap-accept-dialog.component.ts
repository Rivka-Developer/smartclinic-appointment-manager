// swap-accept-dialog — אישור קבלת תור מלוח הפנויים.
// מזהיר שהתור כבר בתוך מועד הביטול (לפי ההגדרות), ושאי-הגעה תחויב ב-50%.

import { Component, Input, Output, EventEmitter, OnInit, computed, inject, ChangeDetectionStrategy } from '@angular/core';
import { SwapOfferResponse } from '../../../core/models';
import { DateDisplayService } from '../../../core/i18n/date-display.service';
import { formatTime } from '../../../core/utils/calendar.utils';
import { IconComponent } from '../icon/icon.component';

import { I18nService } from '../../../core/i18n/i18n.service';
import { SettingsService } from '../../../core/services/settings.service';
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-swap-accept-dialog',
  standalone: true,
  imports: [IconComponent],
  templateUrl: './swap-accept-dialog.component.html'
})
export class SwapAcceptDialogComponent implements OnInit {
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;
  private readonly settingsService = inject(SettingsService);

  /** כמה שעות לפני התור נסגרת אפשרות הביטול – מההגדרות, עם 24 כברירת מחדל */
  readonly cancelHours = computed(() => this.settingsService.settings()?.cancellationDeadlineHours ?? 24);
  @Input() offer!: SwapOfferResponse;
  @Input() accepting = false;

  @Output() confirmed = new EventEmitter<void>();
  @Output() closed    = new EventEmitter<void>();

  readonly dates = inject(DateDisplayService);

  ngOnInit(): void {
    this.settingsService.load(); // לא שולח בקשה אם ההגדרות כבר נטענו
  }

  formatTime(iso: string): string {
    return formatTime(iso);
  }

  getEndTime(iso: string, duration: number): string {
    const end = new Date(new Date(iso).getTime() + duration * 60_000);
    return formatTime(end.toISOString());
  }
}
