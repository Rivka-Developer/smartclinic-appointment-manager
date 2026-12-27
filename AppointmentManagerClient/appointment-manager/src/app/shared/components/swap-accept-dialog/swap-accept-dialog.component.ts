// swap-accept-dialog — אישור קבלת תור מלוח הפנויים.
// מזהיר שהתור בתוך 24 שעות ולא ניתן לביטול.

import { Component, Input, Output, EventEmitter, inject, ChangeDetectionStrategy } from '@angular/core';
import { SwapOfferResponse } from '../../../core/models';
import { DateDisplayService } from '../../../core/i18n/date-display.service';
import { formatTime } from '../../../core/utils/calendar.utils';
import { IconComponent } from '../icon/icon.component';

import { I18nService } from '../../../core/i18n/i18n.service';
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-swap-accept-dialog',
  standalone: true,
  imports: [IconComponent],
  templateUrl: './swap-accept-dialog.component.html'
})
export class SwapAcceptDialogComponent {
  readonly t = inject(I18nService).t;
  @Input() offer!: SwapOfferResponse;
  @Input() accepting = false;

  @Output() confirmed = new EventEmitter<void>();
  @Output() closed    = new EventEmitter<void>();

  readonly dates = inject(DateDisplayService);

  formatTime(iso: string): string {
    return formatTime(iso);
  }

  getEndTime(iso: string, duration: number): string {
    const end = new Date(new Date(iso).getTime() + duration * 60_000);
    return formatTime(end.toISOString());
  }
}
