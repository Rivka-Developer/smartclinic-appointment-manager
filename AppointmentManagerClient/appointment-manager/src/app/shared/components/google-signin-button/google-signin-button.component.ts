// src/app/shared/components/google-signin-button/google-signin-button.component.ts
// ─────────────────────────────────────────────────────────────────────────────
// כפתור "התחברות עם Google" (Google Identity Services).
//
// טוען את ה-Client ID מ-environment, מאתחל את google.accounts.id
// ומצייר את הכפתור הרשמי של Google בתוך div. בעת בחירת חשבון,
// גוגל מחזירה ID Token חתום דרך callback — הרכיב פולט אותו החוצה
// כדי שהקומפוננטה ההורה (login/register) תשלח אותו לשרת לאימות.
//
// הסקריפט https://accounts.google.com/gsi/client נטען גלובלית ב-index.html.
// ─────────────────────────────────────────────────────────────────────────────

import { AfterViewInit, Component, ElementRef, EventEmitter, Input, OnDestroy, Output, ViewChild, inject } from '@angular/core';
import { environment } from '../../../../environments/environment';
import { I18nService } from '../../../core/i18n/i18n.service';

declare global {
  interface Window {
    google?: any;
  }
}

@Component({
  selector: 'app-google-signin-button',
  standalone: true,
  templateUrl: './google-signin-button.component.html',
  styleUrls: ['./google-signin-button.component.css']
})
export class GoogleSigninButtonComponent implements AfterViewInit, OnDestroy {
  private readonly i18n = inject(I18nService);
  @ViewChild('buttonContainer', { static: true }) buttonContainer!: ElementRef<HTMLDivElement>;

  /** פולט את ה-ID Token שהתקבל מ-Google לאחר בחירת חשבון */
  @Output() googleToken = new EventEmitter<string>();

  /** הטקסט על הכפתור: 'signin_with' (כניסה) בדף הכניסה, 'signup_with' (הרשמה) בדף ההרשמה */
  @Input() text: 'signin_with' | 'signup_with' | 'continue_with' = 'signin_with';

  /** נפלט אחרי שהכפתור צויר, כדי שההורה יציג סביבו מפריד "או" רק כשיש כפתור */
  @Output() rendered = new EventEmitter<void>();

  private waitTimer?: ReturnType<typeof setInterval>;

  /** הסקריפט של Google נטען ב-async, ולפעמים עוד לא קיים כשהרכיב מוצג: מחכים לו עד 10 שניות */
  ngAfterViewInit(): void {
    if (window.google) { this.render(); return; }
    let tries = 0;
    this.waitTimer = setInterval(() => {
      if (window.google) { this.stopWaiting(); this.render(); }
      else if (++tries >= 40) this.stopWaiting(); // הסקריפט לא נטען (חסום ברשת וכו'): בלי כפתור
    }, 250);
  }

  ngOnDestroy(): void {
    this.stopWaiting();
  }

  private stopWaiting(): void {
    clearInterval(this.waitTimer);
    this.waitTimer = undefined;
  }

  private render(): void {
    window.google.accounts.id.initialize({
      client_id: environment.googleClientId,
      callback: (response: { credential: string }) => this.googleToken.emit(response.credential)
    });

    window.google.accounts.id.renderButton(this.buttonContainer.nativeElement, {
      type: 'standard',
      theme: 'outline',
      size: 'large',
      width: this.buttonWidth(),
      locale: this.i18n.lang(), // הטקסט בכפתור של Google לפי שפת הממשק
      text: this.text
    });
    this.rendered.emit();
  }

  /** רוחב הכפתור: 320 במחשב, צר יותר בטלפון, ולעולם לא רחב מהמקום שיש לו (Google מקבל 200–400) */
  private buttonWidth(): number {
    const preferred = window.matchMedia('(max-width: 600px)').matches ? 260 : 320;
    const available = this.buttonContainer.nativeElement.clientWidth || preferred;
    return Math.max(200, Math.min(preferred, available));
  }
}
