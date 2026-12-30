// src/app/features/admin/clients/clients.component.ts
// ─────────────────────────────────────────────────────────────────────────────
// עמוד ניהול לקוחות של המנהלת.
//
// מציג:
//   1. טבלת כל הלקוחות הרשומות עם שם, טלפון, מייל וסה"כ תורים
//   2. תיבת חיפוש בזמן אמת לפי שם או טלפון
//   3. דיאלוג היסטוריית תורים ללקוחה נבחרת
//   4. דיאלוג אישור ביטול תור מתוך ההיסטוריה
// ─────────────────────────────────────────────────────────────────────────────

import { Component, DestroyRef, HostListener, inject, signal, computed, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe, NgClass } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { UsersService } from '../../../core/services/users.service';
import { AppointmentsService } from '../../../core/services/appointments.service';
import { SnackService } from '../../../core/services/snack.service';
import { SpinnerComponent } from '../../../shared/components/spinner/spinner.component';
import { CancelConfirmDialogComponent } from '../../../shared/components/cancel-confirm-dialog/cancel-confirm-dialog.component';
import { UserHistoryResponse, AppointmentResponse, UserResponse } from '../../../core/models';
import { I18nService } from '../../../core/i18n/i18n.service';
import { DateDisplayService } from '../../../core/i18n/date-display.service';
import { statusClass, statusLabel } from '../../../core/utils/appointment-status.utils';
import { performCancel } from '../../../core/utils/signal.utils';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-clients',
  standalone: true,
  imports: [DatePipe, NgClass, FormsModule, SpinnerComponent, IconComponent, CancelConfirmDialogComponent],
  templateUrl: './clients.component.html',
  styleUrls: ['./clients.component.scss']
})
export class ClientsComponent implements OnInit {
  /** חשוף כ-readonly כדי שהתבנית תוכל לגשת ל-clients() ו-loading() ישירות */
  readonly usersService      = inject(UsersService);
  private apptService        = inject(AppointmentsService);
  private snack              = inject(SnackService);
  readonly dates             = inject(DateDisplayService);
  readonly i18n              = inject(I18nService);
  readonly t                 = this.i18n.t;
  private destroyRef         = inject(DestroyRef);
  private router             = inject(Router);

  /** טקסט החיפוש הנוכחי – מעודכן בזמן הקלדה */
  searchQuery = signal('');

  /**
   * הלקוחה שהיסטוריית התורים שלה מוצגת בדיאלוג.
   * null = הדיאלוג סגור.
   */
  historyClient = signal<UserHistoryResponse | null>(null);

  /** האם ההיסטוריה נטענת כעת מה-API? */
  historyLoading = signal(false);

  /** האם בקשת הביטול בתהליך? */
  cancelling = signal(false);

  /** התור שממתין לאישור ביטול; null = דיאלוג הביטול סגור */
  confirmAppt = signal<AppointmentResponse | null>(null);

  /**
   * רשימת הלקוחות לאחר סינון לפי searchQuery.
   * מסנן לפי שם (toLowerCase) או מספר טלפון.
   * ריק = מחזיר את כל הרשימה.
   */
  filteredClients = computed(() => {
    const q = this.searchQuery().toLowerCase();
    if (!q) return this.usersService.clients();
    return this.usersService.clients().filter(c =>
      c.fullName.toLowerCase().includes(q) || c.phoneNumber.includes(q)
    );
  });

  /** הלקוח שממתין לאישור מחיקה; null = דיאלוג המחיקה סגור */
  confirmDeleteClient = signal<UserResponse | null>(null);

  /** האם בקשת המחיקה בתהליך? */
  deleting = signal(false);

  // ─── הוספת לקוחה מראש ───────────────────────────────────────────────────
  // רק לקוחה שהמנהלת הוסיפה (לפי טלפון) יכולה להירשם בעצמה למערכת.

  /** האם דיאלוג הוספת לקוחה פתוח? */
  showAddDialog = signal(false);

  /** שם הלקוחה בטופס ההוספה */
  newName = signal('');

  /** טלפון הלקוחה בטופס ההוספה (כפי שהוקלד – ננקה מקפים ורווחים לפני השליחה) */
  newPhone = signal('');

  /** האם בקשת ההוספה בתהליך? */
  adding = signal(false);

  /** הטלפון לאחר ניקוי – ספרות בלבד */
  private cleanPhone = computed(() => this.newPhone().replace(/\D/g, ''));

  /** האם השם תקין (לפחות 2 תווים) */
  nameValid = computed(() => this.newName().trim().length >= 2);

  /** האם הטלפון תקין – אותה תבנית כמו בשרת */
  phoneValid = computed(() => /^0[2-9]\d{7,8}$/.test(this.cleanPhone()));

  /** פותח את דיאלוג ההוספה עם טופס ריק */
  openAddDialog(): void {
    this.newName.set('');
    this.newPhone.set('');
    this.showAddDialog.set(true);
  }

  /** שולח את הלקוחה החדשה לשרת ומרענן את הרשימה */
  addClient(): void {
    if (!this.nameValid() || !this.phoneValid() || this.adding()) return;

    this.adding.set(true);
    this.usersService.createClient({ fullName: this.newName().trim(), phoneNumber: this.cleanPhone() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: c => {
          this.snack.success(this.i18n.format(this.t().clients.added, { name: c.fullName }));
          this.adding.set(false);
          this.showAddDialog.set(false);
          this.usersService.loadClients();
        },
        error: err => {
          this.snack.error(this.i18n.errorText(err, this.t().clients.addFailed));
          this.adding.set(false);
        }
      });
  }

  /** האם הלקוחה הוזנה על ידי המנהלת ועדיין לא נרשמה בעצמה */
  isPending(client: UserResponse): boolean {
    return client.role === 'ManagedClient';
  }

  /** האימייל להצגה בהיסטוריה: ללקוחה שעוד לא נרשמה יש רק אימייל פנימי, ולא מציגים אותו */
  readonly historyEmail = computed(() => {
    const h = this.historyClient();
    if (!h) return null;
    const client = this.usersService.clients().find(c => c.id === h.id);
    return client && this.isPending(client) ? null : h.email;
  });

  /**
   * Esc סוגר את החלון העליון: מחיקה, הוספה או היסטוריה.
   * כשחלון אישור הביטול פתוח, הוא סוגר את עצמו (ומסמן defaultPrevented), וההיסטוריה נשארת.
   */
  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: Event): void {
    if (event.defaultPrevented || this.confirmAppt()) return;
    if (this.confirmDeleteClient()) { if (!this.deleting()) this.confirmDeleteClient.set(null); }
    else if (this.showAddDialog()) { if (!this.adding()) this.showAddDialog.set(false); }
    else if (this.historyClient()) this.historyClient.set(null);
  }

  /** מהיסטוריה לקביעת תור ללקוחה */
  bookFromHistory(): void {
    const h = this.historyClient();
    if (!h) return;
    this.historyClient.set(null);
    this.router.navigate(['/admin/book'], { queryParams: { phone: h.phoneNumber, name: h.fullName } });
  }

  /** טוען את רשימת הלקוחות בעת אתחול הקומפוננטה */
  ngOnInit(): void { this.usersService.loadClients(); }

  /**
   * טוען היסטוריית תורים ללקוחה לפי ID ופותח את דיאלוג ההיסטוריה.
   * מציג ספינר בזמן הטעינה.
   */
  loadHistory(id: string): void {
    this.historyLoading.set(true);
    this.usersService.getClientHistory(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: h => { this.historyClient.set(h); this.historyLoading.set(false); },
      error: () => { this.snack.error(this.t().clients.historyFailed); this.historyLoading.set(false); }
    });
  }

  /** מציב את התור ב-confirmAppt ופותח את דיאלוג אישור הביטול */
  startCancel(appt: AppointmentResponse): void {
    this.confirmAppt.set(appt);
  }

  /**
   * מבצע ביטול תור לאחר אישור המשתמשת.
   * לאחר הצלחה: מסגר הדיאלוג, מרענן את ההיסטוריה להצגת הסטטוס החדש.
   */
  confirmCancel(notifyWaitlist: boolean): void {
    const appt = this.confirmAppt();
    if (!appt) return;
    performCancel(
      this.apptService.cancel(appt.id, notifyWaitlist),
      this.cancelling,
      () => {
        this.snack.success(this.t().booking.cancelled);
        this.confirmAppt.set(null);
        const client = this.historyClient();
        if (client) this.loadHistory(client.id);
      },
      err => this.snack.error(this.i18n.errorText(err, this.t().adminCalendar.cancelFailed)),
      this.destroyRef
    );
  }

  /** פותח את דיאלוג אישור המחיקה עבור לקוח מסוים */
  startDelete(client: UserResponse): void {
    this.confirmDeleteClient.set(client);
  }

  /** מבצע מחיקת לקוח לאחר אישור — מוחק גם את כל התורים שלו */
  confirmDelete(): void {
    const client = this.confirmDeleteClient();
    if (!client || this.deleting()) return;

    this.deleting.set(true);
    this.usersService.deleteUser(client.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.snack.success(this.i18n.format(this.t().clients.deleted, { name: client.fullName }));
        this.confirmDeleteClient.set(null);
        this.deleting.set(false);
        this.usersService.loadClients();
      },
      error: err => {
        this.snack.error(this.i18n.errorText(err, this.t().clients.deleteFailed));
        this.deleting.set(false);
      }
    });
  }

  /** פותח את מסך קביעת התור כשהלקוחה כבר בחורה */
  bookFor(client: UserResponse): void {
    this.router.navigate(['/admin/book'], { queryParams: { phone: client.phoneNumber, name: client.fullName } });
  }

  readonly statusClass = statusClass;
  readonly statusLabel = statusLabel;

  isPast(startTime: string): boolean {
    return new Date(startTime) < new Date();
  }
}
