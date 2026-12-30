// src/app/shared/components/update-banner/update-banner.component.ts
// ─────────────────────────────────────────────────────────────────────────────
// פס "יש גרסה חדשה של האתר" (PWA).
//
// ה-service worker מוריד גרסה חדשה ברקע, אבל הדף הפתוח ממשיך לרוץ על הישנה.
// הפס מציע לרענן, ולא מרענן לבד, כדי לא למחוק טופס שהמשתמשת באמצע למלא.
// אפשר לסגור אותו; הגרסה החדשה תיטען בכל מקרה בכניסה הבאה.
// ─────────────────────────────────────────────────────────────────────────────

import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { PwaService } from '../../../core/services/pwa.service';
import { I18nService } from '../../../core/i18n/i18n.service';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-update-banner',
  standalone: true,
  template: `
    @if (pwa.updateReady() && !dismissed()) {
      <div class="update-banner" role="status">
        <span>{{ t().pwa.updateReady }}</span>
        <button type="button" class="reload" (click)="pwa.reload()">{{ t().pwa.reload }}</button>
        <button type="button" class="dismiss" [attr.aria-label]="t().common.close" (click)="dismissed.set(true)">✕</button>
      </div>
    }
  `,
  styles: [`
    .update-banner {
      position: fixed;
      top: 76px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 9998;
      max-width: calc(100vw - 32px);
      display: flex;
      align-items: center;
      gap: 12px;
      padding-block: 10px;
      padding-inline: 16px 12px;
      border-radius: var(--radius-md);
      background: var(--primary);
      color: white;
      font-size: 0.9rem;
      font-weight: 500;
      box-shadow: var(--shadow-xl);
    }
    button {
      min-height: 36px;
      border: none;
      border-radius: var(--radius-sm, 6px);
      cursor: pointer;
      font: inherit;
    }
    .reload {
      padding: 0 14px;
      background: var(--accent);
      color: white;
      font-weight: 600;
    }
    .dismiss {
      width: 36px;
      background: transparent;
      color: inherit;
      opacity: .8;
    }
    .dismiss:hover { opacity: 1; }
  `]
})
export class UpdateBannerComponent {
  readonly pwa = inject(PwaService);
  readonly t = inject(I18nService).t;
  readonly dismissed = signal(false);
}
