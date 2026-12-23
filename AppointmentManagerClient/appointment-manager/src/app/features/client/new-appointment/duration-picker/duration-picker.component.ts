// src/app/features/client/new-appointment/duration-picker/duration-picker.component.ts
// ─────────────────────────────────────────────────────────────────────────────
// שלב 1 בקביעת תור: בחירת משך הטיפול.
//
// כפתורי − / + ופס גרירה, 5–120 דקות בקפיצות של 5.
// המשך ממולא מראש על ידי ההורה (30 ללקוחה חדשה, או משך התור האחרון שלא בוטל).
//
// duration         – המשך הנבחר (model: דו-כיווני מול ההורה)
// previousDuration – משך התור הקודם, להצגה בלבד (null = לקוחה חדשה)
// eveningMax       – המשך המקסימלי בערב, להצגת הערה כשהמשך ארוך ממנו
// continued        – נפלט בלחיצה על "המשך"
// ─────────────────────────────────────────────────────────────────────────────

import { Component, ChangeDetectionStrategy, computed, input, model, output } from '@angular/core';

export const MIN_DURATION = 5;
export const MAX_DURATION = 120;
export const DURATION_STEP = 5;

/** מצמיד משך לטווח החוקי ולכפולה של 5 */
export function clampDuration(value: number): number {
  if (!Number.isFinite(value)) return MIN_DURATION;
  const rounded = Math.round(value / DURATION_STEP) * DURATION_STEP;
  return Math.min(MAX_DURATION, Math.max(MIN_DURATION, rounded));
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-duration-picker',
  standalone: true,
  templateUrl: './duration-picker.component.html',
  styleUrls: ['./duration-picker.component.css']
})
export class DurationPickerComponent {
  readonly duration         = model.required<number>();
  readonly previousDuration = input<number | null>(null);
  readonly eveningMax       = input<number | null>(null);
  readonly continued        = output<void>();

  readonly MIN = MIN_DURATION;
  readonly MAX = MAX_DURATION;
  readonly STEP = DURATION_STEP;

  readonly canDec = computed(() => this.duration() > MIN_DURATION);
  readonly canInc = computed(() => this.duration() < MAX_DURATION);

  /** הערה כשהמשך ארוך מהמקסימום של הערב: אז יוצגו רק שעות בוקר */
  readonly eveningNote = computed(() => {
    const max = this.eveningMax();
    return max != null && this.duration() > max
      ? `בערב ניתן לקבוע תורים עד ${max} דקות, ולכן יוצגו רק שעות בוקר.`
      : null;
  });

  dec(): void { this.duration.set(clampDuration(this.duration() - DURATION_STEP)); }
  inc(): void { this.duration.set(clampDuration(this.duration() + DURATION_STEP)); }

  onSlide(event: Event): void {
    this.duration.set(clampDuration(Number((event.target as HTMLInputElement).value)));
  }
}
