// src/app/shared/components/cancel-confirm-dialog/cancel-confirm-dialog.component.ts
// ─────────────────────────────────────────────────────────────────────────────
// דיאלוג אישור ביטול תור – משותף ללקוחה ולמנהלת.
//
// מציג פרטי התור (תאריך עברי, לועזי, שעה) ושואל אישור לביטול.
// ה-API call עצמו נשאר בקומפוננטה האב – הדיאלוג רק מציג UI ופולט אירועים.
//
// רשימת ההמתנה:
//   • ללקוחה – שורת הסבר: אם יש ממתינות ליום הזה, הן יקבלו מייל שהתפנה מקום.
//   • למנהלת – תיבת סימון (מסומנת מראש) "לשלוח מייל לממתינות". הבחירה נפלטת ב-confirmed.
//
// @Input  appointment  – התור שעומד להיות מבוטל
// @Input  question     – שאלת האישור (שונה בין מנהלת ללקוחה)
// @Input  cancelling   – האם הביטול בתהליך (מושבת כפתור)
// @Input  admin        – מנהלת: מציגים את תיבת הסימון במקום שורת ההסבר
// @Input  waitingCount – כמה ממתינות יש ליום הזה, אם ידוע (מוצג ליד תיבת הסימון)
// @Output confirmed    – נפלט כשהמשתמשת לוחצת "כן, בטל": true = לשלוח מייל לממתינות
// @Output closed       – נפלט כאשר המשתמשת לוחצת "חזרה" או מחוץ לדיאלוג
// ─────────────────────────────────────────────────────────────────────────────

import { Component, Input, Output, EventEmitter, inject, ChangeDetectionStrategy, HostListener, signal } from '@angular/core';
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
  templateUrl: './cancel-confirm-dialog.component.html',
  styles: [`
    .waitlist-note { margin: 12px 0 0; font-size: 0.85rem; color: var(--text-mid); }
    .waitlist-check {
      display: flex; align-items: flex-start; gap: 8px; margin-top: 14px;
      font-size: 0.88rem; color: var(--text-dark); cursor: pointer;
      input { margin-top: 3px; flex-shrink: 0; }
    }
    .waitlist-hint { display: block; font-size: 0.78rem; color: var(--text-muted); margin-top: 2px; }
  `]
})
export class CancelConfirmDialogComponent {
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;
  @Input() appointment!: AppointmentResponse;
  /** השאלה שמוצגת; בלי ערך – "האם לבטל את התור?" בשפה הנוכחית */
  @Input() question?: string;
  @Input() cancelling = false;
  @Input() admin = false;
  /** null = לא ידוע (למשל ממסך הלקוחות) */
  @Input() waitingCount: number | null = null;

  /** true = לשלוח מייל לממתינות ליום הזה */
  @Output() confirmed = new EventEmitter<boolean>();
  @Output() closed    = new EventEmitter<void>();

  readonly dates = inject(DateDisplayService);

  /** מנהלת: לשלוח מייל לממתינות (ברירת מחדל: כן) */
  readonly notifyWaitlist = signal(true);

  confirm(): void {
    this.confirmed.emit(this.admin ? this.notifyWaitlist() : true);
  }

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
