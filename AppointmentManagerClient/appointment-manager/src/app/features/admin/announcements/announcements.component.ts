// src/app/features/admin/announcements/announcements.component.ts
// ─────────────────────────────────────────────────────────────────────────────
// מסך ההודעות הכלליות של המנהלת.
//   - טופס פרסום / עריכה: כותרת, תוכן, תאריך סיום (לא חובה), "דחופה".
//     דחופה = גם במייל לכל הלקוחות, ולכן מבקשים אישור עם מספר הנמענות.
//   - רשימת ההודעות עם מצב התצוגה ומצב השליחה במייל.
//   - פעולות: עריכה, מחיקה, ושליחה במייל של הודעה רגילה (הופכת אותה לדחופה).
// בלי polling – כפתור רענון מעדכן את מצב השליחה.
// ─────────────────────────────────────────────────────────────────────────────

import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, HostListener, OnInit,
  computed, inject, signal, viewChild
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { AnnouncementsService } from '../../../core/services/announcements.service';
import { SnackService } from '../../../core/services/snack.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { DateDisplayService } from '../../../core/i18n/date-display.service';
import { SpinnerComponent } from '../../../shared/components/spinner/spinner.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import {
  ANNOUNCEMENT_BODY_MAX, ANNOUNCEMENT_TITLE_MAX, AdminAnnouncementResponse
} from '../../../core/models';

/** חלון אישור: פרסום דחופה, שליחה במייל של הודעה קיימת, או מחיקה */
type PendingConfirm =
  | { kind: 'create' }
  | { kind: 'send'; item: AdminAnnouncementResponse }
  | { kind: 'delete'; item: AdminAnnouncementResponse };

/** התאריך המקומי בפורמט yyyy-MM-dd (לשדה התאריך ולשרת) */
function toDateParam(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-announcements',
  standalone: true,
  imports: [FormsModule, SpinnerComponent, EmptyStateComponent, IconComponent],
  templateUrl: './announcements.component.html',
  styleUrls: ['./announcements.component.css']
})
export class AnnouncementsComponent implements OnInit {
  private service    = inject(AnnouncementsService);
  private snack      = inject(SnackService);
  private dates      = inject(DateDisplayService);
  private destroyRef = inject(DestroyRef);
  readonly i18n      = inject(I18nService);
  readonly t         = this.i18n.t;

  readonly titleMax = ANNOUNCEMENT_TITLE_MAX;
  readonly bodyMax  = ANNOUNCEMENT_BODY_MAX;
  readonly today    = toDateParam(new Date());

  private formCard = viewChild<ElementRef<HTMLElement>>('formCard');

  // ── רשימה ──────────────────────────────────────────
  readonly items          = signal<AdminAnnouncementResponse[]>([]);
  readonly recipientCount = signal(0);
  readonly loading        = signal(true);
  readonly failed         = signal(false);

  // ── טופס ───────────────────────────────────────────
  readonly title     = signal('');
  readonly body      = signal('');
  readonly expiresOn = signal('');
  readonly isUrgent  = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly saving    = signal(false);

  readonly canSubmit = computed(() =>
    !this.saving() &&
    this.title().trim().length > 0 && this.title().length <= this.titleMax &&
    this.body().trim().length > 0 && this.body().length <= this.bodyMax);

  // ── פעולות על הודעה ───────────────────────────────
  readonly pending = signal<PendingConfirm | null>(null);
  readonly busyId  = signal<string | null>(null);

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.pending() && !this.saving() && !this.busyId()) this.pending.set(null);
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.service.getAdmin().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: res => {
        this.items.set(res.items);
        this.recipientCount.set(res.emailRecipientCount);
        this.loading.set(false);
      },
      error: () => { this.loading.set(false); this.failed.set(true); }
    });
  }

  // ── טופס ───────────────────────────────────────────

  submit(): void {
    if (!this.canSubmit()) return;
    if (this.editingId()) { this.saveEdit(); return; }
    if (this.isUrgent()) { this.pending.set({ kind: 'create' }); return; }
    this.create();
  }

  startEdit(item: AdminAnnouncementResponse): void {
    this.editingId.set(item.id);
    this.title.set(item.title);
    this.body.set(item.body);
    // תאריך שכבר עבר לא יתקבל בשרת – מנקים אותו, והמנהלת תבחר חדש אם צריך
    this.expiresOn.set(item.expiresOn && item.expiresOn >= this.today ? item.expiresOn : '');
    this.isUrgent.set(item.isUrgent);
    this.formCard()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  resetForm(): void {
    this.editingId.set(null);
    this.title.set('');
    this.body.set('');
    this.expiresOn.set('');
    this.isUrgent.set(false);
  }

  private create(): void {
    this.saving.set(true);
    const urgent = this.isUrgent();
    this.service.create({
      title: this.title().trim(),
      body: this.body().trim(),
      isUrgent: urgent,
      expiresOn: this.expiresOn() || null
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: created => {
        this.saving.set(false);
        this.pending.set(null);
        this.items.update(list => [created, ...list]);
        this.resetForm();
        this.snack.success(urgent ? this.t().announcements.publishedUrgent : this.t().announcements.published);
      },
      error: err => {
        this.saving.set(false);
        this.pending.set(null);
        this.snack.error(this.i18n.errorText(err, this.t().announcements.saveFailed));
      }
    });
  }

  private saveEdit(): void {
    const id = this.editingId()!;
    this.saving.set(true);
    this.service.update(id, {
      title: this.title().trim(),
      body: this.body().trim(),
      expiresOn: this.expiresOn() || null
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: updated => {
        this.saving.set(false);
        this.replace(updated);
        this.resetForm();
        this.snack.success(this.t().announcements.updated);
      },
      error: err => {
        this.saving.set(false);
        this.snack.error(this.i18n.errorText(err, this.t().announcements.saveFailed));
      }
    });
  }

  // ── אישור ─────────────────────────────────────────

  confirm(): void {
    const p = this.pending();
    if (!p) return;
    if (p.kind === 'create') this.create();
    else if (p.kind === 'send') this.sendEmail(p.item);
    else this.remove(p.item);
  }

  private sendEmail(item: AdminAnnouncementResponse): void {
    this.busyId.set(item.id);
    this.service.sendEmail(item.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: updated => {
        this.busyId.set(null);
        this.pending.set(null);
        this.replace(updated);
        this.snack.success(this.t().announcements.emailStarted);
      },
      error: err => {
        this.busyId.set(null);
        this.pending.set(null);
        this.snack.error(this.i18n.errorText(err, this.t().announcements.emailFailed));
        this.load(); // ייתכן שהמצב השתנה בינתיים (למשל לחיצה כפולה)
      }
    });
  }

  private remove(item: AdminAnnouncementResponse): void {
    this.busyId.set(item.id);
    this.service.delete(item.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.busyId.set(null);
        this.pending.set(null);
        this.items.update(list => list.filter(a => a.id !== item.id));
        if (this.editingId() === item.id) this.resetForm();
        this.snack.success(this.t().announcements.deleted);
      },
      error: err => {
        this.busyId.set(null);
        this.pending.set(null);
        this.snack.error(this.i18n.errorText(err, this.t().announcements.deleteFailed));
      }
    });
  }

  private replace(updated: AdminAnnouncementResponse): void {
    this.items.update(list => list.map(a => a.id === updated.id ? updated : a));
  }

  // ── תצוגה ─────────────────────────────────────────

  /** "27 בדצמ׳ 2026" / "Dec 27, 2026" */
  formatDate(value: string): string {
    return this.dates.gregorian(this.parseDate(value), { day: 'numeric', month: 'short', year: 'numeric' });
  }

  /** תאריך בלי שעה (yyyy-MM-dd) נקרא כיום מקומי ולא כחצות UTC */
  private parseDate(value: string): Date {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(value);
  }

  /** שורת מצב המייל של הודעה */
  emailLine(a: AdminAnnouncementResponse): string {
    const t = this.t().announcements;
    const params = { sent: a.emailSentCount, total: a.emailRecipients, failed: a.emailFailedCount };
    switch (a.emailStatus) {
      case 'None':    return t.emailNone;
      case 'Sending': return this.i18n.format(t.emailSending, params);
      case 'Sent':
        return this.i18n.format(t.emailSent, params) +
          (a.emailFailedCount > 0 ? ' · ' + this.i18n.format(t.emailFailedPart, params) : '');
    }
  }

  canSendEmail(a: AdminAnnouncementResponse): boolean {
    return a.emailStatus === 'None' && a.isActive;
  }
}
