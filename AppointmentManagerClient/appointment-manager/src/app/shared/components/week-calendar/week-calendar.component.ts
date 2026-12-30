import {
  Component, Input, Output, EventEmitter,
  ContentChild, TemplateRef, inject, signal, computed, OnInit,
  ChangeDetectionStrategy, DestroyRef
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { SpinnerComponent } from '../spinner/spinner.component';
import { HebrewCalendarService } from '../../../core/services/hebrew-calendar.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { DateDisplayService } from '../../../core/i18n/date-display.service';
import { buildWeekDays, WeekDayBase, WeekBuiltEvent } from '../../../core/utils/calendar.utils';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-week-calendar',
  standalone: true,
  imports: [NgTemplateOutlet, SpinnerComponent],
  templateUrl: './week-calendar.component.html',
  styleUrls: ['./week-calendar.component.scss']
})
export class WeekCalendarComponent implements OnInit {
  private hebrewCalendar = inject(HebrewCalendarService);
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;
  readonly dates = inject(DateDisplayService);

  @Input() title       = '';
  @Input() subtitle    = '';
  @Input() loading     = false;
  @Input() hasAnyEvening = false;
  @Input() minWeek     = -Infinity;
  @Input() maxWeek     =  Infinity;
  @Input() spinnerText = '';
  /** הסתרת עמודות שישי-שבת (ברירת מחדל: מוצגות, כמו בלוח של המנהלת) */
  @Input() hideWeekend = false;
  /** גובה מינימלי קטן יותר לשורות, כדי שבשבוע רגוע לא יישאר הרבה רווח ריק */
  @Input() compact = false;
  /** כותרת על קו ההפרדה בין בוקר לערב (ריק = בלי כותרת) */
  @Input() eveningLabel = '';
  /** השבוע שמוצג בטעינה הראשונה (0 = השבוע הנוכחי) */
  @Input() initialWeek = 0;
  /** יום להדגשה בכותרת (למשל היום שנבחר בלוח החודשי). בטלפון זה גם היום שמוצג */
  @Input() set highlightDate(value: Date | null) {
    this.highlight.set(value);
    this.phoneDayIndex.set(null); // בחירה בלוח החודשי גוברת על בחירה קודמת בפס הימים
  }
  get highlightDate(): Date | null { return this.highlight(); }
  private readonly highlight = signal<Date | null>(null);

  @Output() weekBuilt      = new EventEmitter<WeekBuiltEvent>();
  @Output() dayHeaderClick = new EventEmitter<{ day: WeekDayBase; index: number }>();

  @ContentChild('dayHeaderExtra') dayHeaderExtraTpl?: TemplateRef<any>;
  @ContentChild('dayMorning')     dayMorningTpl?:     TemplateRef<any>;
  @ContentChild('dayEvening')     dayEveningTpl?:     TemplateRef<any>;

  weekOffset       = signal(0);
  internalWeekDays = signal<WeekDayBase[]>([]);

  /** טווח השבוע בלוח הראשי של השפה: עברי בעברית, לועזי באנגלית */
  weekLabelMain = computed(() => {
    const d = this.internalWeekDays();
    if (!d.length) return '';
    return `${this.dates.primary(d[0].date)} – ${this.dates.primary(d[6].date)}`;
  });

  /** טווח השבוע בלוח השני: לועזי מלא בעברית ("27 בדצמבר – 2 בינואר"), עברי בתעתיק באנגלית */
  weekLabelSub = computed(() => {
    const d = this.internalWeekDays();
    if (!d.length) return '';
    if (!this.i18n.isRtl()) return `${this.dates.hebrew(d[0].date)} – ${this.dates.hebrew(d[6].date)}`;
    const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' };
    return `${this.dates.gregorian(d[0].date, opts)} – ${this.dates.gregorian(d[6].date, opts)}`;
  });

  /** כל ימי השבוע שאפשר להציג, עם האינדקס המקורי (0–6) כדי שהתבניות של ההורה יישארו מסונכרנות */
  weekDays = computed(() => {
    const all = this.internalWeekDays().map((day, index) => ({ day, index }));
    return this.hideWeekend ? all.filter(d => !d.day.isWeekend) : all;
  });

  // ─── תצוגת טלפון: יום אחד בכל פעם ─────────────────────────────────────────
  /** האם המסך צר (עד 600px, כמו bp.phone ב-_breakpoints.scss) */
  readonly isPhone = signal(false);
  /** היום שנבחר בפס הימים (אינדקס 0–6). null = ברירת מחדל לפי phoneDefaultIndex */
  private readonly phoneDayIndex = signal<number | null>(null);

  /** ברירת מחדל: היום שסומן בלוח החודשי, אחרת היום, אחרת היום הראשון שלא עבר */
  private readonly phoneDefaultIndex = computed(() => {
    const days = this.weekDays();
    if (!days.length) return 0;
    const h = this.highlight();
    const pick =
      (h && days.find(d => d.day.date.toDateString() === h.toDateString())) ||
      days.find(d => d.day.isToday) ||
      days.find(d => !d.day.isPast) ||
      days[0];
    return pick.index;
  });

  /** האינדקס של היום שמוצג בטלפון (תמיד אחד מהימים של weekDays) */
  readonly phoneIndex = computed(() => {
    const chosen = this.phoneDayIndex();
    return chosen !== null && this.weekDays().some(d => d.index === chosen) ? chosen : this.phoneDefaultIndex();
  });

  /** הימים שמוצגים בפועל: כל השבוע, ובטלפון רק היום שנבחר */
  visibleDays = computed(() => {
    const all = this.weekDays();
    if (!this.isPhone()) return all;
    const i = this.phoneIndex();
    return all.filter(d => d.index === i);
  });

  gridColumns = computed(() => `repeat(${this.visibleDays().length || 7}, 1fr)`);
  /** רוחב מינימלי לפי מספר העמודות: 5 ימים נכנסים גם ליד הלוח החודשי ברוחב 1024 */
  gridMinWidth = computed(() => this.isPhone() ? 0 : (this.visibleDays().length || 7) * 104);

  /** תווית קצרה לפס הימים: "א׳" + יום בחודש */
  shortDay(date: Date): { name: string; main: string; sub: string } {
    return { name: this.t().common.dayNamesShort[date.getDay()], ...this.dates.dayCell(date) };
  }

  selectPhoneDay(index: number): void {
    this.phoneDayIndex.set(index);
  }

  /** מעבר ליום הקודם/הבא בטלפון (בהחלקה). בקצה השבוע עוברים לשבוע הסמוך */
  stepPhoneDay(dir: 1 | -1): void {
    const days = this.weekDays();
    const pos = days.findIndex(d => d.index === this.phoneIndex());
    const next = days[pos + dir];
    if (next) { this.phoneDayIndex.set(next.index); return; }
    if (this.loading) return;
    if (dir === 1 && this.canGoNext()) {
      this.nextWeek();
      this.phoneDayIndex.set(this.weekDays()[0]?.index ?? null);
    } else if (dir === -1 && this.canGoPrev()) {
      this.prevWeek();
      this.phoneDayIndex.set(this.weekDays().at(-1)?.index ?? null);
    }
  }

  // החלקה אופקית על הלוח מחליפה יום (בעברית: החלקה ימינה = היום הבא, כמו כיוון הקריאה)
  private touchStart: { x: number; y: number } | null = null;

  onTouchStart(e: TouchEvent): void {
    if (!this.isPhone() || e.touches.length !== 1) { this.touchStart = null; return; }
    this.touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }

  onTouchEnd(e: TouchEvent): void {
    const start = this.touchStart;
    this.touchStart = null;
    if (!start || !e.changedTouches.length) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return; // גלילה רגילה, לא החלקה
    const forward = this.i18n.isRtl() ? dx > 0 : dx < 0;
    this.stepPhoneDay(forward ? 1 : -1);
  }

  canGoPrev = computed(() => this.weekOffset() > this.minWeek);
  canGoNext = computed(() => this.weekOffset() < this.maxWeek);

  constructor() {
    if (typeof window !== 'undefined' && window.matchMedia) {
      const mq = window.matchMedia('(max-width: 600px)');
      this.isPhone.set(mq.matches);
      const onChange = (e: MediaQueryListEvent) => this.isPhone.set(e.matches);
      mq.addEventListener('change', onChange);
      inject(DestroyRef).onDestroy(() => mq.removeEventListener('change', onChange));
    }
  }

  ngOnInit(): void {
    this.weekOffset.set(Math.min(this.maxWeek, Math.max(this.minWeek, this.initialWeek)));
    this.buildInternalWeek();
  }

  prevWeek(): void {
    this.phoneDayIndex.set(null);
    this.weekOffset.update(w => w - 1);
    this.buildInternalWeek();
  }

  nextWeek(): void {
    this.phoneDayIndex.set(null);
    this.weekOffset.update(w => w + 1);
    this.buildInternalWeek();
  }

  onDayHeaderClick(day: WeekDayBase, index: number): void {
    if (!day.isPast && !day.isWeekend) {
      this.dayHeaderClick.emit({ day, index });
    }
  }

  isHighlighted(date: Date): boolean {
    return !!this.highlightDate && this.highlightDate.toDateString() === date.toDateString();
  }

  /** מעבר ישיר לשבוע מסוים (0 = השבוע הנוכחי), בתוך הגבולות minWeek–maxWeek */
  goToWeek(offset: number): void {
    const target = Math.min(this.maxWeek, Math.max(this.minWeek, offset));
    this.phoneDayIndex.set(null);
    this.weekOffset.set(target);
    this.buildInternalWeek();
  }

  /** קריאה חיצונית מה-parent לאחר שינוי נתונים (ביטול תור, שמירת משמרת וכו') */
  rebuildWeek(): void {
    this.buildInternalWeek();
  }

  private buildInternalWeek(): void {
    const { days, weekStart, weekEnd } = buildWeekDays(this.weekOffset(), this.hebrewCalendar, this.i18n.t().common.dayNames);
    this.internalWeekDays.set(days);
    this.weekBuilt.emit({ weekOffset: this.weekOffset(), days, weekStart, weekEnd });
  }
}
