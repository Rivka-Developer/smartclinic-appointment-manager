// src/app/features/admin/stats/stats.component.ts
// ─────────────────────────────────────────────────────────────────────────────
// מסך הסטטיסטיקות של המנהלת.
//
// מציג לטווח תאריכים (ברירת מחדל: 3 החודשים האחרונים, עד היום):
//   1. מספרים מהירים: תורים, תפוסה, אחוז ביטולים, לקוחות
//   2. מפת תפוסה לפי יום בשבוע ושעה
//   3. תורים לאורך זמן (לפי שבוע או חודש, לפי אורך הטווח)
//   4. לקוחות חדשות מול חוזרות
//   5. השעות שהכי פחות מתמלאות
//
// קריאה אחת לשרת לכל טווח. האחוזים מחושבים כאן מהדקות שהשרת מחזיר.
// ─────────────────────────────────────────────────────────────────────────────

import { Component, ChangeDetectionStrategy, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { StatsService } from '../../../core/services/stats.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { DateDisplayService } from '../../../core/i18n/date-display.service';
import { AdminStatsResponse, HeatmapCell } from '../../../core/models';
import { toLocalDateStr } from '../../../core/utils/calendar.utils';
import { SpinnerComponent } from '../../../shared/components/spinner/spinner.component';

type Preset = 'month' | 'quarter' | 'half' | 'year';

/** כמה חודשים אחורה כל קיצור דרך */
const PRESET_MONTHS: Record<Preset, number> = { month: 1, quarter: 3, half: 6, year: 12 };
const MAX_RANGE_DAYS = 366;

/** תא במפה כפי שהוא מוצג: אחוז ושלב צבע (0–4), או null אם השעה לא הייתה פתוחה */
interface ViewCell { hour: number; pct: number | null; step: number; cell: HeatmapCell | null; }
interface ViewRow { day: number; name: string; cells: ViewCell[]; totalPct: number | null; }

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-admin-stats',
  standalone: true,
  imports: [FormsModule, SpinnerComponent],
  templateUrl: './stats.component.html',
  styleUrls: ['./stats.component.scss']
})
export class StatsComponent implements OnInit {
  private statsService = inject(StatsService);
  private destroyRef   = inject(DestroyRef);
  private dates        = inject(DateDisplayService);
  readonly i18n        = inject(I18nService);
  readonly t           = this.i18n.t;

  readonly presets: Preset[] = ['month', 'quarter', 'half', 'year'];
  readonly preset = signal<Preset | null>('quarter');

  /** שדות התאריך בטופס (YYYY-MM-DD) */
  readonly today = toLocalDateStr(new Date());
  fromStr = signal(this.presetFrom('quarter'));
  toStr   = signal(this.today);

  loading = signal(true);
  failed  = signal(false);
  rangeError = signal(false);
  readonly stats = signal<AdminStatsResponse | null>(null);

  /** שמות הימים: 1.11.2026 הוא יום ראשון, ולכן היום ה-d בשבוע הוא 1.11 + d */
  private readonly dayNames = Array.from({ length: 7 }, (_, d) => this.dates.weekday(new Date(2026, 10, 1 + d)));

  readonly isEmpty = computed(() => {
    const s = this.stats()?.summary;
    return !!s && s.shiftMinutes === 0 && s.appointments === 0 && s.cancelled === 0;
  });

  // ── מספרים מהירים ────────────────────────────────────────────────────────
  readonly occupancyPct = computed(() => {
    const s = this.stats()?.summary;
    return s && s.shiftMinutes > 0 ? pct(s.bookedMinutes, s.shiftMinutes) : null;
  });

  readonly cancelPct = computed(() => {
    const s = this.stats()?.summary;
    const total = s ? s.appointments + s.cancelled : 0;
    return s && total > 0 ? pct(s.cancelled, total) : null;
  });

  readonly bookedHours = computed(() => hours(this.stats()?.summary.bookedMinutes ?? 0));
  readonly shiftHours  = computed(() => hours(this.stats()?.summary.shiftMinutes ?? 0));

  // ── מפת תפוסה ────────────────────────────────────────────────────────────
  /** השעות שמופיעות במפה: מהשעה הראשונה שהייתה פתוחה עד האחרונה */
  readonly hours = computed(() => {
    const cells = this.stats()?.heatmap ?? [];
    if (cells.length === 0) return [];
    const min = Math.min(...cells.map(c => c.hour));
    const max = Math.max(...cells.map(c => c.hour));
    return Array.from({ length: max - min + 1 }, (_, i) => min + i);
  });

  /** שורה לכל יום שהייתה בו משמרת או תור. ראשון עד חמישי תמיד, שישי ושבת רק אם היו */
  readonly rows = computed<ViewRow[]>(() => {
    const cells = this.stats()?.heatmap ?? [];
    const byKey = new Map(cells.map(c => [`${c.dayOfWeek}-${c.hour}`, c]));
    return [0, 1, 2, 3, 4, 5, 6]
      .filter(day => day <= 4 || cells.some(c => c.dayOfWeek === day))
      .map(day => {
        const dayCells = cells.filter(c => c.dayOfWeek === day);
        const shift = dayCells.reduce((sum, c) => sum + c.shiftMinutes, 0);
        const booked = dayCells.reduce((sum, c) => sum + c.bookedMinutes, 0);
        return {
          day,
          name: this.dayNames[day],
          totalPct: shift > 0 ? pct(booked, shift) : null,
          cells: this.hours().map(hour => {
            const cell = byKey.get(`${day}-${hour}`) ?? null;
            const p = cell && cell.shiftMinutes > 0 ? pct(cell.bookedMinutes, cell.shiftMinutes) : null;
            return { hour, cell, pct: p, step: p === null ? 0 : stepOf(p) };
          })
        };
      });
  });

  readonly legendSteps = [0, 1, 2, 3, 4];

  // ── מגמה ─────────────────────────────────────────────────────────────────
  readonly trend = computed(() => {
    const s = this.stats();
    if (!s) return [];
    const max = Math.max(1, ...s.trend.map(p => p.appointments));
    return s.trend.map(p => {
      const start = dayOf(p.start);
      return {
        ...p,
        label: s.trendUnit === 'week'
          ? this.dates.gregorian(start, { day: 'numeric', month: 'numeric' })
          : this.dates.gregorian(start, { month: 'short' }),
        heightPct: (p.appointments / max) * 100,
        occupancyPct: p.shiftMinutes > 0 ? pct(p.bookedMinutes, p.shiftMinutes) : null
      };
    });
  });

  // ── לקוחות ───────────────────────────────────────────────────────────────
  readonly clientsTotal = computed(() => {
    const c = this.stats()?.clients;
    return c ? c.new + c.returning : 0;
  });

  readonly newPct = computed(() => this.clientsTotal() > 0 ? pct(this.stats()!.clients.new, this.clientsTotal()) : 0);

  // ── שעות שלא מתמלאות ─────────────────────────────────────────────────────
  readonly weakSlots = computed(() => (this.stats()?.weakSlots ?? []).map(c => ({
    day: this.dayNames[c.dayOfWeek],
    range: `${c.hour}:00–${c.hour + 1}:00`,
    pct: pct(c.bookedMinutes, c.shiftMinutes),
    hours: hours(c.shiftMinutes)
  })));

  ngOnInit(): void {
    this.load();
  }

  choosePreset(p: Preset): void {
    this.preset.set(p);
    this.fromStr.set(this.presetFrom(p));
    this.toStr.set(this.today);
    this.load();
  }

  /** כפתור "הצגה" אחרי שינוי ידני של התאריכים */
  applyCustom(): void {
    this.preset.set(null);
    this.load();
  }

  load(): void {
    const from = parseDate(this.fromStr());
    const to = parseDate(this.toStr());
    const days = from && to ? Math.round((to.getTime() - from.getTime()) / 86_400_000) + 1 : 0;
    if (days < 1 || days > MAX_RANGE_DAYS) {
      this.rangeError.set(true);
      return;
    }
    this.rangeError.set(false);
    this.loading.set(true);
    this.failed.set(false);
    this.statsService.getAdminStats(from!, to!).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: s => { this.stats.set(s); this.loading.set(false); },
      error: () => { this.loading.set(false); this.failed.set(true); }
    });
  }

  /** טקסט הריחוף של תא במפה */
  cellTitle(row: ViewRow, c: ViewCell): string {
    const range = `${c.hour}:00–${c.hour + 1}:00`;
    if (!c.cell || c.pct === null) return `${row.name} ${range}: ${this.t().stats.closed}`;
    return this.i18n.format(this.t().stats.cellTitle, {
      day: row.name, range, pct: c.pct,
      booked: hours(c.cell.bookedMinutes), open: hours(c.cell.shiftMinutes)
    });
  }

  formatRange(): string {
    const s = this.stats();
    if (!s) return '';
    const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'numeric', year: 'numeric' };
    return `${this.dates.gregorian(dayOf(s.from), opts)} – ${this.dates.gregorian(dayOf(s.to), opts)}`;
  }

  private presetFrom(p: Preset): string {
    const now = new Date();
    return toLocalDateStr(new Date(now.getFullYear(), now.getMonth() - PRESET_MONTHS[p], now.getDate() + 1));
  }
}

function pct(part: number, whole: number): number {
  return Math.min(100, Math.round((part / whole) * 100));
}

/** שעות עם ספרה אחת אחרי הנקודה לכל היותר: 90 דקות → 1.5 */
function hours(minutes: number): number {
  return Math.round(minutes / 6) / 10;
}

/** שלב הצבע במפה: 0–19%, 20–39%, 40–59%, 60–79%, 80–100% */
function stepOf(p: number): number {
  return Math.min(4, Math.floor(p / 20));
}

function parseDate(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}

/** תאריך מהשרת ("2026-11-01T00:00:00Z") כיום מקומי, בלי שאזור הזמן יזיז אותו ליום הקודם */
function dayOf(iso: string): Date {
  return parseDate(iso.substring(0, 10)) ?? new Date(iso);
}
