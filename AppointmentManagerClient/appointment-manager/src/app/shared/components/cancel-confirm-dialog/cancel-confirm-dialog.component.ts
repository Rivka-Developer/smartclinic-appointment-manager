// src/app/shared/components/cancel-confirm-dialog/cancel-confirm-dialog.component.ts
// ─────────────────────────────────────────────────────────────────────────────
// דיאלוג אישור ביטול תור – משותף ללקוחה ולמנהלת.
//
// מציג פרטי התור (תאריך עברי, לועזי, שעה) ושואל אישור לביטול.
// ה-API call עצמו נשאר בקומפוננטה האב – הדיאלוג רק מציג UI ופולט אירועים.
//
// @Input  appointment – התור שעומד להיות מבוטל
// @Input  question    – שאלת האישור (שונה בין מנהלת ללקוחה)
// @Input  cancelling  – האם הביטול בתהליך (מושבת כפתור)
// @Output confirmed   – נפלט כאשר המשתמשת לוחצת "כן, בטל"
// @Output closed      – נפלט כאשר המשתמשת לוחצת "חזרה" או מחוץ לדיאלוג
// ─────────────────────────────────────────────────────────────────────────────

import { Component, Input, Output, EventEmitter, inject, ChangeDetectionStrategy, HostListener } from '@angular/core';
import { DatePipe } from '@angular/common';
import { AppointmentResponse } from '../../../core/models';
import { DateDisplayService } from '../../../core/i18n/date-display.service';
import { IconComponent } from '../icon/icon.component';

import { I18nService } from '../../../core/i18n/i18n.service';
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-cancel-confirm-dialog',
  standalone: true,
  imports: [DatePipe, IconComponent],
  templateUrl: './cancel-confirm-dialog.component.html'
})
export class CancelConfirmDialogComponent {
  readonly t = inject(I18nService).t;
  @Input() appointment!: AppointmentResponse;
  /** השאלה שמוצגת; בלי ערך – "האם לבטל את התור?" בשפה הנוכחית */
  @Input() question?: string;
  @Input() cancelling = false;

  @Output() confirmed = new EventEmitter<void>();
  @Output() closed    = new EventEmitter<void>();

  readonly dates = inject(DateDisplayService);

  /**
   * Esc סוגר את הדיאלוג (אלא אם הביטול באמצע).
   * preventDefault מסמן לחלון שמתחת (למשל היסטוריה) שה-Esc כבר טופל, כדי שלא ייסגר גם הוא.
   */
  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: Event): void {
    event.preventDefault();
    if (!this.cancelling) this.closed.emit();
  }
}
