// src/app/shared/components/header/header.component.ts
// ─────────────────────────────────────────────────────────────────────────────
// כותרת עמוד גלובלית (App Header).
//
// מוצג בכל עמוד כאשר המשתמשת מחוברת (isLoggedIn() = true).
// מציג:
//   - לוגו + שם המערכת (לחיצה מנווטת לדף הבית המתאים)
//   - תפריט ניווט: שונה ללקוחה ולמנהלת
//   - שם המשתמשת המחוברת + כפתור התנתקות
//   - כפתור "התקנת האפליקציה" (PWA), כשהדפדפן מאפשר התקנה
//
// במסך צר התפריט מתקפל לכפתור ☰ עם מגירה צדדית. המגירה נסגרת במעבר עמוד,
// ב-Esc ובלחיצה על הרקע, ובזמן שהיא פתוחה הדף שמאחוריה לא נגלל.
//
// הקומפוננטה מוצבת ב-app.component.ts מעל ה-<router-outlet>.
// ─────────────────────────────────────────────────────────────────────────────

import { Component, inject, ChangeDetectionStrategy, signal, effect, DOCUMENT, HostListener, ElementRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { LangSwitchComponent } from '../lang-switch/lang-switch.component';
import { PwaService } from '../../../core/services/pwa.service';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-header',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, LangSwitchComponent],
  templateUrl: './header.component.html',
  styleUrls: ['./header.component.scss']
})
export class HeaderComponent {
  /** גישה לשירות האימות לצורך isLoggedIn(), isAdmin(), user(), logout() */
  readonly auth = inject(AuthService);
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;
  /** כפתור "התקנת האפליקציה" */
  readonly pwa = inject(PwaService);

  private readonly doc = inject(DOCUMENT);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

  /** האם המגירה (תפריט במסך צר) פתוחה */
  readonly menuOpen = signal(false);

  constructor() {
    // מעבר עמוד סוגר את המגירה
    inject(Router).events
      .pipe(filter(e => e instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => this.menuOpen.set(false));

    // נעילת גלילת הדף מאחורי המגירה, ופוקוס לתוכה כשהיא נפתחת
    effect(() => {
      const open = this.menuOpen();
      this.doc.body.style.overflow = open ? 'hidden' : '';
      if (open) {
        queueMicrotask(() => this.host.nativeElement.querySelector<HTMLElement>('.drawer-close')?.focus());
      }
    });
  }

  openMenu(): void { this.menuOpen.set(true); }

  closeMenu(): void {
    if (!this.menuOpen()) return;
    this.menuOpen.set(false);
    // הפוקוס חוזר לכפתור ☰ כדי שניווט מקלדת לא "ייפול" לראש הדף
    this.host.nativeElement.querySelector<HTMLElement>('.menu-toggle')?.focus();
  }

  @HostListener('document:keydown.escape', ['$event'])
  onEscape(e: Event): void {
    if (this.menuOpen()) {
      e.preventDefault();
      this.closeMenu();
    }
  }

  /** אם החלון הורחב בזמן שהמגירה פתוחה, סוגרים כדי שהגלילה לא תישאר נעולה */
  @HostListener('window:resize')
  onResize(): void {
    if (this.menuOpen() && window.innerWidth > 1024) this.menuOpen.set(false);
  }
}
