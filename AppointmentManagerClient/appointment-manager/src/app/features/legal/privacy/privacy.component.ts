// src/app/features/legal/privacy/privacy.component.ts
// ─────────────────────────────────────────────────────────────────────────────
// עמוד מדיניות פרטיות – ציבורי (לא דורש כניסה).
// נדרש גם עבור מסך ההסכמה של Google (OAuth), שדורש קישור ציבורי למדיניות.
//
// את פרטי העסק יש למלא בקבועים למטה.
// ─────────────────────────────────────────────────────────────────────────────

import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { Location } from '@angular/common';

/** שם האחראית על המידע – בינתיים שם המפתחת, עד שיהיה שם של בעלת העסק */
const BUSINESS_NAME = 'רבקה אביעזרי';
/** כתובת אימייל לפניות בנושא פרטיות */
const CONTACT_EMAIL = 'rivka.code@gmail.com';
/** תאריך העדכון האחרון של המדיניות */
const LAST_UPDATED = 'דצמבר 2026';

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

  readonly businessName = BUSINESS_NAME;
  readonly contactEmail = CONTACT_EMAIL;
  readonly lastUpdated  = LAST_UPDATED;

  back(): void {
    this.location.back();
  }
}
