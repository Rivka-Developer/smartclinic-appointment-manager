// src/app/shared/components/beta-banner/beta-banner.component.ts
// ─────────────────────────────────────────────────────────────────────────────
// פס "האתר בשלב הרצה" – בראש כל העמודים (גם לפני התחברות), עם כפתור
// "ספרי לנו" שפותח חלון פנייה הנשלח דרך האתר (FeedbackDialogComponent).
// אחרי סגירת הפס נשארת לשונית "משוב" קטנה בצד המסך, כדי שתמיד אפשר לפנות.
// הסגירה נשמרת ב-sessionStorage בלבד – בביקור הבא הפס חוזר.
// ─────────────────────────────────────────────────────────────────────────────

import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { I18nService } from '../../../core/i18n/i18n.service';
import { FeedbackDialogComponent } from '../feedback-dialog/feedback-dialog.component';
import { IconComponent } from '../icon/icon.component';

const DISMISS_KEY = 'betaBannerDismissed';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-beta-banner',
  standalone: true,
  imports: [FeedbackDialogComponent, IconComponent],
  templateUrl: './beta-banner.component.html',
  styleUrls: ['./beta-banner.component.scss']
})
export class BetaBannerComponent {
  readonly t = inject(I18nService).t;

  readonly visible = signal(!this.readDismissed());
  readonly dialogOpen = signal(false);

  open(): void {
    this.dialogOpen.set(true);
  }

  dismiss(): void {
    this.visible.set(false);
    try { sessionStorage.setItem(DISMISS_KEY, '1'); } catch { /* מצב פרטי – מתעלמים */ }
  }

  private readDismissed(): boolean {
    try { return sessionStorage.getItem(DISMISS_KEY) === '1'; } catch { return false; }
  }
}
