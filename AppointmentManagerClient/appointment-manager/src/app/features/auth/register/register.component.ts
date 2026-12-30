// src/app/features/auth/register/register.component.ts
// ─────────────────────────────────────────────────────────────────────────────
// דף הרשמה למערכת (Register Page).
//
// מאפשר ללקוחות חדשים ליצור חשבון עם:
//   - שם מלא, טלפון, מייל, סיסמה (מינימום 6 תווים)
//   - ההרשמה פתוחה רק למספרי טלפון שהמנהלת הזינה מראש
//
// לאחר הרשמה מוצלחת: AuthService._persist() מנתב לדף הבית של הלקוח.
// בשגיאה: מציג את הודעת השרת (מספר לא מורשה / כבר רשום / אימייל תפוס).
//
// קבצים:
//   register.component.html – תבנית הטופס
//   register.component.css  – עיצוב עמוד ההרשמה
// ─────────────────────────────────────────────────────────────────────────────

import { Component, inject, signal , ChangeDetectionStrategy} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { SnackService } from '../../../core/services/snack.service';
import { PolicyModalComponent } from '../../../shared/components/policy-modal/policy-modal.component';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { I18nService } from '../../../core/i18n/i18n.service';
import { LangSwitchComponent } from '../../../shared/components/lang-switch/lang-switch.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-register',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, PolicyModalComponent, IconComponent, LangSwitchComponent],
  templateUrl: './register.component.html',
  styleUrls: ['../auth.shared.scss', './register.component.css']
})
export class RegisterComponent {
  private fb = inject(FormBuilder);
  private auth = inject(AuthService);
  private snack = inject(SnackService);
  private router = inject(Router);
  private i18n = inject(I18nService);
  readonly t = this.i18n.t;

  loading       = signal(false);
  showPolicy    = signal(false);

  /** האם להציג את הסיסמה כטקסט גלוי (טוגל עין) */
  showPassword  = signal(false);

  /**
   * הטופס הריאקטיבי עם ולידציות:
   * - fullName:    נדרש
   * - phoneNumber: נדרש (אין ולידציה על פורמט – הפשטה מכוונת)
   * - email:       נדרש + פורמט מייל תקין
   * - password:    נדרש + מינימום 6 תווים
   */
  form = this.fb.group({
    fullName:    ['', Validators.required],
    phoneNumber: ['', Validators.required],
    email:       ['', [Validators.required, Validators.email]],
    password:    ['', [Validators.required, Validators.minLength(6)]]
  });

  /**
   * נקרא בעת לחיצה על "הרשמה" (ngSubmit).
   *
   * 1. בודק תקינות הטופס
   * 2. מציג spinner
   * 3. שולח בקשת הרשמה
   * 4. בהצלחה: AuthService._persist() מנתב לדף הבית
   * 5. בשגיאה (לרוב מייל כבר קיים): מציג הודעה
   */
  submit(): void {
    if (this.form.invalid) return;
    this.loading.set(true);
    const v = this.form.value; // שולפים את כל ערכי הטופס
    this.auth.register({
      fullName: v.fullName!,
      email: v.email!,
      // ניקוי מקפים ורווחים: השרת מצפה לספרות בלבד, ומזהה את הלקוחה לפי המספר שהמנהלת הזינה
      phoneNumber: v.phoneNumber!.replace(/\D/g, ''),
      password: v.password!
    }).subscribe({
      next: () => this.showPolicy.set(true),
      error: err => {
        // השרת מחזיר הודעה מפורטת בעברית (מספר לא מורשה / כבר רשום / אימייל תפוס)
        this.snack.error(this.i18n.errorText(err, this.t().auth.registerFailed));
        this.loading.set(false);
      }
    });
  }

  onPolicyAccepted(): void {
    this.router.navigate(['/client/home']);
  }

  /** מחליף בין הצגת הסיסמה כטקסט גלוי לבין הסתרתה */
  togglePasswordVisibility(): void {
    this.showPassword.update(v => !v);
  }
}
