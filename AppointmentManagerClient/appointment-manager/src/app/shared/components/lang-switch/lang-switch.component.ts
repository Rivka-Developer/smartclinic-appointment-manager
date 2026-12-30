// src/app/shared/components/lang-switch/lang-switch.component.ts
// ─────────────────────────────────────────────────────────────────────────────
// בורר שפה: "עברית | English". הבחירה נשמרת והדף נטען מחדש בשפה החדשה.
// משתמשת מחוברת: קודם מעדכנים את השפה בשרת (מיילים, צ'אטבוט), ואז טוענים מחדש –
// גם אם העדכון נכשל, כדי שהממשק לא ייתקע.
// ─────────────────────────────────────────────────────────────────────────────

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { I18nService, Lang } from '../../../core/i18n/i18n.service';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-lang-switch',
  standalone: true,
  template: `
    <div class="lang-switch" role="group" [attr.aria-label]="i18n.t().lang.switchLabel">
      @for (option of options; track option) {
        <button type="button"
                class="lang-btn"
                [class.active]="i18n.lang() === option"
                [attr.aria-pressed]="i18n.lang() === option"
                [attr.lang]="option"
                (click)="choose(option)">
          {{ i18n.t().lang[option] }}
        </button>
      }
    </div>
  `,
  styles: [`
    .lang-switch {
      display: inline-flex;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      overflow: hidden;
    }
    .lang-btn {
      background: transparent;
      border: none;
      padding: 4px 10px;
      font-family: var(--font-body);
      font-size: 0.8rem;
      color: var(--text-muted);
      cursor: pointer;
      &:hover { color: var(--primary); }
      &.active { background: var(--primary-50); color: var(--primary); font-weight: 600; }
      & + & { border-inline-start: 1px solid var(--border); }
    }
    /* במסך מגע: אזור לחיצה של 44px לפחות */
    @media (pointer: coarse) {
      .lang-btn { min-height: 44px; padding: 8px 16px; font-size: 0.9rem; }
    }
  `]
})
export class LangSwitchComponent {
  readonly i18n = inject(I18nService);
  private readonly auth = inject(AuthService);
  readonly options: Lang[] = ['he', 'en'];

  private busy = false;

  choose(lang: Lang): void {
    if (lang === this.i18n.lang() || this.busy) return;
    if (!this.auth.isLoggedIn()) {
      this.i18n.setLang(lang);
      return;
    }
    this.busy = true;
    this.auth.setLanguage(lang).subscribe({
      complete: () => this.i18n.setLang(lang),
      error: () => this.i18n.setLang(lang)
    });
  }
}
