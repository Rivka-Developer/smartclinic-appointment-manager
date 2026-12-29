// src/app/shared/components/add-to-calendar/add-to-calendar.component.ts
// ─────────────────────────────────────────────────────────────────────────────
// כפתור "הוספה ליומן" עם תפריט קטן: Google Calendar, או קובץ .ics ל-Outlook וליומנים אחרים.
// הכול נבנה בדפדפן (calendar-export.ts) – אין פנייה לשרת.
// שם העסק לכותרת האירוע נלקח מההגדרות (SettingsService), עם SmartClinic כברירת מחדל.
// ─────────────────────────────────────────────────────────────────────────────

import { ChangeDetectionStrategy, Component, ElementRef, HostListener, computed, inject, input, signal } from '@angular/core';
import { I18nService } from '../../../core/i18n/i18n.service';
import { SettingsService } from '../../../core/services/settings.service';
import { CalendarEvent, downloadIcs, googleCalendarUrl } from '../../../core/utils/calendar-export';
import { IconComponent } from '../icon/icon.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-add-to-calendar',
  standalone: true,
  imports: [IconComponent],
  template: `
    <div class="atc">
      <button type="button" class="btn btn-outline" [class.btn-sm]="small()"
              aria-haspopup="menu" [attr.aria-expanded]="open()"
              (click)="toggle($event)">
        <app-icon name="calendar" [size]="small() ? 14 : 16"></app-icon>
        {{ t().addToCalendar.button }}
      </button>
      @if (open()) {
        <div class="atc-menu" role="menu"
             [style.top.px]="menuPos().top" [style.bottom.px]="menuPos().bottom"
             [style.left.px]="menuPos().left" [style.right.px]="menuPos().right">
          <a role="menuitem" class="atc-item" [href]="googleUrl()" target="_blank" rel="noopener" (click)="open.set(false)">
            {{ t().addToCalendar.google }}
          </a>
          <button type="button" role="menuitem" class="atc-item" (click)="download()">
            {{ t().addToCalendar.file }}
          </button>
        </div>
      }
    </div>
  `,
  styles: [`
    .atc { position: relative; display: inline-block; }
    .atc .btn { display: inline-flex; align-items: center; gap: 6px; }
    .atc-menu {
      /* fixed ולא absolute: הכרטיסים באתר הם overflow:hidden וחותכים תפריט שיוצא מהם */
      position: fixed;
      z-index: 1000;
      min-width: 220px;
      background: var(--bg-white);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      box-shadow: var(--shadow-lg);
      padding: 4px;
      display: flex;
      flex-direction: column;
    }
    .atc-item {
      display: block;
      width: 100%;
      text-align: start;
      background: transparent;
      border: none;
      border-radius: var(--radius-sm);
      padding: 9px 12px;
      font-family: var(--font-body);
      font-size: 0.88rem;
      color: var(--text-mid);
      text-decoration: none;
      cursor: pointer;
      white-space: nowrap;
      &:hover, &:focus-visible { background: var(--primary-50); color: var(--primary); }
    }
  `]
})
export class AddToCalendarComponent {
  private readonly i18n = inject(I18nService);
  private readonly settings = inject(SettingsService);
  private readonly host = inject(ElementRef<HTMLElement>);

  /** שעת התחלה כפי שהגיעה מהשרת: "YYYY-MM-DDTHH:mm:ss" (שעון ישראל) */
  readonly start = input.required<string>();
  readonly durationMinutes = input.required<number>();
  /** מזהה התור – כדי שהורדה חוזרת של הקובץ תעדכן את אותו אירוע */
  readonly appointmentId = input<string | undefined>(undefined);
  /** כפתור קטן (ברשימת התורים) */
  readonly small = input(false);
  /** לאיזה צד של הכפתור התפריט נצמד: start (ברירת מחדל) או end, כשהכפתור בקצה הכרטיס */
  readonly menuAlign = input<'start' | 'end'>('start');

  readonly t = this.i18n.t;
  readonly open = signal(false);

  /** מיקום התפריט על המסך (position: fixed), מחושב מהכפתור בכל פתיחה */
  readonly menuPos = signal<{ top?: number; bottom?: number; left?: number; right?: number }>({});

  /** גובה משוער של התפריט – כדי לפתוח כלפי מעלה כשאין מקום מתחת לכפתור */
  private static readonly MENU_HEIGHT = 100;

  private readonly event = computed<CalendarEvent>(() => {
    const name = this.settings.settings()?.businessName?.trim() || 'SmartClinic';
    return {
      title: this.i18n.format(this.t().addToCalendar.eventTitle, { name }),
      start: this.start(),
      durationMinutes: this.durationMinutes(),
      uid: this.appointmentId()
    };
  });

  readonly googleUrl = computed(() => googleCalendarUrl(this.event()));

  constructor() {
    // טוען פעם אחת בלבד בכל האפליקציה (load מתעלם מקריאה חוזרת)
    this.settings.load();
  }

  toggle(e: MouseEvent): void {
    if (this.open()) { this.open.set(false); return; }
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    // "start" בעברית = צד ימין של הכפתור; "end" = צד שמאל (ולהפך באנגלית)
    const alignRight = this.i18n.isRtl() === (this.menuAlign() === 'start');
    const pos: { top?: number; bottom?: number; left?: number; right?: number } = alignRight
      ? { right: vw - rect.right }
      : { left: rect.left };
    if (rect.bottom + 4 + AddToCalendarComponent.MENU_HEIGHT > vh) pos.bottom = vh - rect.top + 4;
    else pos.top = rect.bottom + 4;
    this.menuPos.set(pos);
    this.open.set(true);
  }

  /** בגלילה או בשינוי גודל החלון התפריט כבר לא צמוד לכפתור – סוגרים */
  @HostListener('window:scroll')
  @HostListener('window:resize')
  onViewportChange(): void {
    if (this.open()) this.open.set(false);
  }

  download(): void {
    downloadIcs(this.event());
    this.open.set(false);
  }

  /** לחיצה מחוץ לרכיב סוגרת את התפריט */
  @HostListener('document:click', ['$event'])
  onDocumentClick(e: MouseEvent): void {
    if (this.open() && !this.host.nativeElement.contains(e.target as Node)) this.open.set(false);
  }

  @HostListener('document:keydown.escape', ['$event'])
  onEscape(e: Event): void {
    if (!this.open()) return;
    this.open.set(false);
    e.preventDefault();
  }
}
