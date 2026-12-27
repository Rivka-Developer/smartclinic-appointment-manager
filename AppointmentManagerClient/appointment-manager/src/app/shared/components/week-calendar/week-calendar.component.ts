import {
  Component, Input, Output, EventEmitter,
  ContentChild, TemplateRef, inject, signal, computed, OnInit
, ChangeDetectionStrategy} from '@angular/core';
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
  styleUrls: ['./week-calendar.component.css']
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
  /** יום להדגשה בכותרת (למשל היום שנבחר בלוח החודשי) */
  @Input() highlightDate: Date | null = null;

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

  /** הימים שמוצגים בפועל, עם האינדקס המקורי (0–6) כדי שהתבניות של ההורה יישארו מסונכרנות */
  visibleDays = computed(() => {
    const all = this.internalWeekDays().map((day, index) => ({ day, index }));
    return this.hideWeekend ? all.filter(d => !d.day.isWeekend) : all;
  });

  gridColumns = computed(() => `repeat(${this.visibleDays().length || 7}, 1fr)`);
  /** רוחב מינימלי לפי מספר העמודות: 5 ימים נכנסים גם ליד הלוח החודשי ברוחב 1024 */
  gridMinWidth = computed(() => (this.visibleDays().length || 7) * 104);

  canGoPrev = computed(() => this.weekOffset() > this.minWeek);
  canGoNext = computed(() => this.weekOffset() < this.maxWeek);

  ngOnInit(): void {
    this.weekOffset.set(Math.min(this.maxWeek, Math.max(this.minWeek, this.initialWeek)));
    this.buildInternalWeek();
  }

  prevWeek(): void {
    this.weekOffset.update(w => w - 1);
    this.buildInternalWeek();
  }

  nextWeek(): void {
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
