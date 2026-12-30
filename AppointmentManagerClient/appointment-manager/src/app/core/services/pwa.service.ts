// src/app/core/services/pwa.service.ts
// ─────────────────────────────────────────────────────────────────────────────
// שירות ה-PWA: התקנת האתר כאפליקציה ועדכון לגרסה חדשה.
//
//   - canInstall()     – הדפדפן מאפשר התקנה (Chrome / Edge / אנדרואיד).
//                        באייפון אין אירוע כזה: מתקינים דרך "שיתוף ← הוספה למסך הבית".
//   - install()        – פותח את חלון ההתקנה של הדפדפן.
//   - updateReady()    – הורדה גרסה חדשה של האתר; מוצג פס עם כפתור רענון.
//   - reload()         – עובר לגרסה החדשה וטוען את הדף מחדש.
//
// האירוע beforeinstallprompt נקלט כבר ב-index.html (לפני שהאפליקציה עולה)
// ונשמר ב-window.__installPrompt, כדי לא לפספס אותו אם הגיע מוקדם.
//
// בדיקת עדכון נעשית כשחוזרים ללשונית / לאפליקציה המותקנת. הבדיקה מורידה רק את
// ngsw.json מהאתר הסטטי, ולא פונה לשרת ה-API, כך שהיא לא מעירה את מסד הנתונים.
// ─────────────────────────────────────────────────────────────────────────────

import { Injectable, inject, signal, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SwUpdate } from '@angular/service-worker';
import { filter } from 'rxjs';

/** האירוע beforeinstallprompt – לא מוגדר בטיפוסים הרגילים של TypeScript */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

declare global {
  interface Window { __installPrompt?: BeforeInstallPromptEvent | null; }
}

@Injectable({ providedIn: 'root' })
export class PwaService {
  private readonly swUpdate = inject(SwUpdate);

  private installPrompt: BeforeInstallPromptEvent | null = window.__installPrompt ?? null;

  readonly canInstall  = signal(this.installPrompt !== null && !this.isStandalone());
  readonly updateReady = signal(false);

  constructor() {
    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault(); // בלי הפס האוטומטי של הדפדפן – יש לנו כפתור משלנו
      this.installPrompt = e as BeforeInstallPromptEvent;
      this.canInstall.set(!this.isStandalone());
    });
    window.addEventListener('appinstalled', () => this.clearInstallPrompt());

    if (!this.swUpdate.isEnabled) return; // בפיתוח (ng serve) אין service worker

    this.swUpdate.versionUpdates
      .pipe(filter(e => e.type === 'VERSION_READY'), takeUntilDestroyed(inject(DestroyRef)))
      .subscribe(() => this.updateReady.set(true));

    // מצב שלא ניתן להתאושש ממנו (למשל קבצים שנמחקו מהשרת) – טוענים מחדש מהרשת
    this.swUpdate.unrecoverable
      .pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe(() => location.reload());

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        this.swUpdate.checkForUpdate().catch(() => { /* אין רשת – ננסה בפעם הבאה */ });
      }
    });
  }

  async install(): Promise<void> {
    const prompt = this.installPrompt;
    if (!prompt) return;
    await prompt.prompt();
    // אפשר להשתמש באירוע רק פעם אחת, גם אם המשתמשת ביטלה
    await prompt.userChoice.catch(() => null);
    this.clearInstallPrompt();
  }

  reload(): void {
    this.swUpdate.activateUpdate()
      .catch(() => null)
      .finally(() => location.reload());
  }

  private clearInstallPrompt(): void {
    this.installPrompt = null;
    window.__installPrompt = null;
    this.canInstall.set(false);
  }

  /** האתר כבר פתוח כאפליקציה מותקנת */
  private isStandalone(): boolean {
    return window.matchMedia?.('(display-mode: standalone)').matches
      || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  }
}
