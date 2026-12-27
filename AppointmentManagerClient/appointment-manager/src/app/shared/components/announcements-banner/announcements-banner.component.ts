// src/app/shared/components/announcements-banner/announcements-banner.component.ts
// ─────────────────────────────────────────────────────────────────────────────
// ההודעות הכלליות מהמנהלת, בראש דף הבית של הלקוחה.
// דחופה – מודגשת באדום. כל הודעה אפשר לסגור; הסגירה נשמרת ב-localStorage
// לפי מזהה ההודעה, כך שהודעה חדשה תופיע גם אם נסגרו קודמות.
// ─────────────────────────────────────────────────────────────────────────────

import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { AnnouncementsService } from '../../../core/services/announcements.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { IconComponent } from '../icon/icon.component';

const DISMISSED_KEY = 'dismissedAnnouncements';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-announcements-banner',
  standalone: true,
  imports: [IconComponent],
  templateUrl: './announcements-banner.component.html',
  styleUrls: ['./announcements-banner.component.css']
})
export class AnnouncementsBannerComponent implements OnInit {
  private service = inject(AnnouncementsService);
  readonly t = inject(I18nService).t;

  private readonly dismissed = signal<string[]>(this.readDismissed());

  /** ההודעות שלא נסגרו – הדחופות קודם */
  readonly visible = computed(() => {
    const hidden = new Set(this.dismissed());
    return this.service.active()
      .filter(a => !hidden.has(a.id))
      .sort((a, b) => Number(b.isUrgent) - Number(a.isUrgent));
  });

  ngOnInit(): void {
    this.service.loadActive();
  }

  dismiss(id: string): void {
    // שומרים רק מזהים של הודעות שעדיין פעילות, כדי שהרשימה לא תגדל לנצח
    const activeIds = new Set(this.service.active().map(a => a.id));
    const next = [...this.dismissed().filter(x => activeIds.has(x)), id];
    this.dismissed.set(next);
    try { localStorage.setItem(DISMISSED_KEY, JSON.stringify(next)); } catch { /* מצב פרטי – מתעלמים */ }
  }

  private readDismissed(): string[] {
    try {
      const parsed = JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? '[]');
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }
}
