// src/app/features/auth/login/login.component.ts
// ─────────────────────────────────────────────────────────────────────────────
// דף כניסה למערכת (Login Page).
//
// מציג טופס עם שדות אימייל וסיסמה.
// בעת שליחה תקינה: שולח בקשה ל-AuthService.login() ומחכה לתגובה.
// ניתוב לדף הבית נעשה אוטומטית ב-AuthService._persist() לאחר כניסה מוצלחת.
// בשגיאה: מציג הודעת snackbar אדומה.
//
// קבצים:
//   login.component.html – תבנית הטופס
//   login.component.css  – עיצוב עמוד הכניסה
//
// ה-guestGuard על הנתיב מבטיח שמשתמשים מחוברים לא יגיעו לדף זה.
// ─────────────────────────────────────────────────────────────────────────────

import { Component, inject, signal , ChangeDetectionStrategy} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { SnackService } from '../../../core/services/snack.service';
import { GoogleSigninButtonComponent } from '../../../shared/components/google-signin-button/google-signin-button.component';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { SpinnerComponent } from '../../../shared/components/spinner/spinner.component';

import { I18nService } from '../../../core/i18n/i18n.service';
import { LangSwitchComponent } from '../../../shared/components/lang-switch/lang-switch.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-login',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    GoogleSigninButtonComponent,
    IconComponent,
    SpinnerComponent,
    LangSwitchComponent
  ],
  templateUrl: './login.component.html',
  styleUrls: ['../auth.shared.scss', './login.component.css']
})
export class LoginComponent {
  private fb = inject(FormBuilder);   // בונה FormGroup בצורה נוחה
  private auth = inject(AuthService);  // לשליחת בקשת כניסה
  private snack = inject(SnackService); // להצגת הודעות שגיאה
  private i18n = inject(I18nService);
  readonly t = this.i18n.t;

  /** האם נשלחת בקשת HTTP ועדיין ממתינים לתשובה? */
  loading = signal(false);

  /** האם להציג את הסיסמה כטקסט גלוי (טוגל עין) */
  showPassword = signal(false);
  /** כפתור Google צויר: רק אז מציגים את המפריד "או" */
  googleReady = signal(false);

  /**
   * הטופס הריאקטיבי עם ולידציה:
   * - email:    נדרש + פורמט מייל תקין
   * - password: נדרש (אין ולידציה על אורך בכניסה)
   */
  form = this.fb.group({
    email:    ['', [Validators.required, Validators.email]],
    password: ['', Validators.required]
  });

  /**
   * נקרא בעת לחיצה על "כניסה" (ngSubmit).
   *
   * 1. בודק שהטופס תקין (כפול – גם הכפתור מושבת, אבל הגנה נוספת)
   * 2. מציג spinner
   * 3. שולח בקשת כניסה
   * 4. בהצלחה: AuthService._persist() מנתב אוטומטית
   * 5. בשגיאה: מציג הודעה ומכבה spinner
   */
  submit(): void {
    if (this.form.invalid) return; // הגנה כפולה – לא אמור לקרות בגלל [disabled]
    this.loading.set(true);
    const { email, password } = this.form.value;
    this.auth.login({ email: email!, password: password! }).subscribe({
      next: () => { /* הניתוב נעשה אוטומטית ב-_persist() ב-AuthService */ },
      error: () => {
        this.snack.error(this.t().auth.loginFailed);
        this.loading.set(false); // מכבים spinner כדי לאפשר ניסיון נוסף
      }
    });
  }

  /** מחליף בין הצגת הסיסמה כטקסט גלוי לבין הסתרתה */
  togglePasswordVisibility(): void {
    this.showPassword.update(v => !v);
  }

  /** נקרא לאחר שהמשתמש בחר חשבון Google; הניתוב נעשה אוטומטית ב-_persist() */
  onGoogleLogin(idToken: string): void {
    this.loading.set(true); // מציגים ספינר עד שהשרת מאמת מול גוגל ומחזיר תשובה
    this.auth.loginWithGoogle(idToken).subscribe({
      // 404 = אין חשבון עם המייל הזה (כניסה עם Google לא יוצרת חשבון חדש) - מציגים את הודעת השרת
      error: (err) => {
        this.snack.error(this.i18n.errorText(err, this.t().auth.googleFailed));
        this.loading.set(false);
      }
    });
  }
}
