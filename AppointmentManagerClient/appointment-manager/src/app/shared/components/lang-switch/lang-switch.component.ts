// src/app/shared/components/lang-switch/lang-switch.component.ts
// ─────────────────────────────────────────────────────────────────────────────
// בורר שפה: "עברית | English". הבחירה נשמרת והדף נטען מחדש בשפה החדשה.
// ─────────────────────────────────────────────────────────────────────────────

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { I18nService, Lang } from '../../../core/i18n/i18n.service';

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
                (click)="i18n.setLang(option)">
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
  `]
})
export class LangSwitchComponent {
  readonly i18n = inject(I18nService);
  readonly options: Lang[] = ['he', 'en'];
}
