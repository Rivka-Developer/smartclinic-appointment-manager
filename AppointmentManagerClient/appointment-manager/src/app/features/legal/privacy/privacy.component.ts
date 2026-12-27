// src/app/features/legal/privacy/privacy.component.ts
// ─────────────────────────────────────────────────────────────────────────────
// עמוד מדיניות פרטיות – ציבורי (לא דורש כניסה).
// נדרש גם עבור מסך ההסכמה של Google (OAuth), שדורש קישור ציבורי למדיניות.
//
// הטקסט עצמו (כולל שם האחראית ותאריך העדכון) נמצא במילון privacy.
// כתובת האימייל לפניות מוגדרת בקבוע למטה.
// ─────────────────────────────────────────────────────────────────────────────

import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { Location } from '@angular/common';
import { I18nService } from '../../../core/i18n/i18n.service';

/** כתובת אימייל לפניות בנושא פרטיות */
const CONTACT_EMAIL = 'rivka.code@gmail.com';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-privacy',
  standalone: true,
  templateUrl: './privacy.component.html',
  // שימוש חוזר בעיצוב של עמוד כללי המערכת
  styleUrls: ['../../client/policy/policy.component.css']
})
export class PrivacyComponent {
  private location = inject(Location);

  readonly i18n = inject(I18nService);
  readonly t    = this.i18n.t;

  /** פריט במדיניות, עם שם האחראית והאימייל במקום {{owner}} / {{email}} */
  item(text: string): string {
    return this.i18n.format(text, { owner: this.t().privacy.owner, email: CONTACT_EMAIL });
  }

  back(): void {
    this.location.back();
  }
}
