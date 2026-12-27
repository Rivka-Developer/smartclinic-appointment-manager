// src/app/features/admin/client-picker/client-picker.component.ts
// ─────────────────────────────────────────────────────────────────────────────
// בחירת לקוחה בקביעת תור של המנהלת.
//
// לפני בחירה: שדה חיפוש (שם או טלפון) עם רשימת התאמות, ובסופה "+ לקוחה חדשה"
//             שפותחת שני שדות – שם וטלפון. אם הטלפון כבר שייך ללקוחה קיימת, בוחרים אותה.
// אחרי בחירה: כרטיס קטן עם השם, הטלפון והתור הבא, וקישור "החלפה".
//
// selected  – הלקוחה שנבחרה (או null)
// nextAppt  – טקסט "התור הבא" להצגה בכרטיס (ההורה מחשב מההיסטוריה)
// picked    – נפלט בבחירת לקוחה קיימת או חדשה
// cleared   – נפלט בלחיצה על "החלפה"
// ─────────────────────────────────────────────────────────────────────────────

import {
  AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, ViewChild,
  computed, inject, input, output, signal
} from '@angular/core';
import { UsersService } from '../../../core/services/users.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { UserResponse } from '../../../core/models';

/** לקוחה שנבחרה לקביעת תור. id = null ללקוחה חדשה שתיווצר בזמן הקביעה */
export interface PickedClient {
  id: string | null;
  name: string;
  phone: string;
}

/** כמה התאמות מוצגות ברשימה */
const MAX_MATCHES = 8;
/** טלפון ישראלי: 0 ואחריו 8–9 ספרות (כמו בהוספת לקוחה) */
const PHONE_RE = /^0[2-9]\d{7,8}$/;

const digitsOf = (s: string) => s.replace(/\D/g, '');

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-client-picker',
  standalone: true,
  imports: [IconComponent],
  templateUrl: './client-picker.component.html',
  styleUrls: ['./client-picker.component.css']
})
export class ClientPickerComponent implements AfterViewInit {
  readonly selected = input<PickedClient | null>(null);
  readonly nextAppt = input<string | null>(null);

  readonly picked  = output<PickedClient>();
  readonly cleared = output<void>();

  readonly usersService = inject(UsersService);
  readonly i18n         = inject(I18nService);
  readonly t            = this.i18n.t;

  @ViewChild('searchInput') private searchInput?: ElementRef<HTMLInputElement>;
  @ViewChild('nameInput') private nameInput?: ElementRef<HTMLInputElement>;

  readonly query     = signal('');
  readonly active    = signal(0);
  readonly creating  = signal(false);
  readonly newName   = signal('');
  readonly newPhone  = signal('');
  readonly triedSave = signal(false);

  /** התאמות לחיפוש: לפי שם (בכל מקום בשם) או לפי ספרות הטלפון */
  readonly matches = computed<UserResponse[]>(() => {
    const q = this.query().trim().toLowerCase();
    if (!q) return [];
    const qDigits = digitsOf(q);
    return this.usersService.clients()
      .filter(c => c.fullName.toLowerCase().includes(q) || (qDigits.length >= 2 && digitsOf(c.phoneNumber).includes(qDigits)))
      .slice(0, MAX_MATCHES);
  });

  /** מספר האפשרויות ברשימה: ההתאמות + "לקוחה חדשה" */
  readonly optionCount = computed(() => this.matches().length + 1);

  readonly phoneValid = computed(() => PHONE_RE.test(digitsOf(this.newPhone())));
  readonly nameValid  = computed(() => this.newName().trim().length >= 2);

  /** לקוחה קיימת עם אותו טלפון שהוקלד בטופס "לקוחה חדשה" */
  readonly existingByPhone = computed(() => {
    const phone = digitsOf(this.newPhone());
    if (!PHONE_RE.test(phone)) return null;
    return this.usersService.clients().find(c => digitsOf(c.phoneNumber) === phone) ?? null;
  });

  constructor() {
    if (this.usersService.clients().length === 0 && !this.usersService.loading()) this.usersService.loadClients();
  }

  ngAfterViewInit(): void {
    this.focusSearch();
  }

  focusSearch(): void {
    setTimeout(() => this.searchInput?.nativeElement.focus());
  }

  onQuery(value: string): void {
    this.query.set(value);
    this.active.set(0);
  }

  /** חצים למעלה/למטה בין האפשרויות, Enter לבחירה, Esc לניקוי */
  onKeydown(e: KeyboardEvent): void {
    if (!this.query().trim()) return;
    const count = this.optionCount();
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      this.active.update(i => (i + 1) % count);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      this.active.update(i => (i - 1 + count) % count);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const i = this.active();
      const list = this.matches();
      if (i < list.length) this.pickExisting(list[i]);
      else this.startCreate();
    } else if (e.key === 'Escape') {
      this.onQuery('');
    }
  }

  pickExisting(c: UserResponse): void {
    this.picked.emit({ id: c.id, name: c.fullName, phone: c.phoneNumber });
    this.reset();
  }

  /** פותח את הטופס, וממלא בו את מה שהוקלד בחיפוש: ספרות לטלפון, אחרת לשם */
  startCreate(): void {
    const q = this.query().trim();
    const isPhone = digitsOf(q).length >= 3 && digitsOf(q).length >= q.replace(/[\s-]/g, '').length;
    this.newName.set(isPhone ? '' : q);
    this.newPhone.set(isPhone ? q : '');
    this.triedSave.set(false);
    this.creating.set(true);
    setTimeout(() => this.nameInput?.nativeElement.focus());
  }

  cancelCreate(): void {
    this.creating.set(false);
    this.focusSearch();
  }

  saveNew(): void {
    this.triedSave.set(true);
    const existing = this.existingByPhone();
    if (existing) { this.pickExisting(existing); return; }
    if (!this.nameValid() || !this.phoneValid()) return;
    this.picked.emit({ id: null, name: this.newName().trim(), phone: digitsOf(this.newPhone()) });
    this.reset();
  }

  change(): void {
    this.cleared.emit();
    this.focusSearch();
  }

  private reset(): void {
    this.query.set('');
    this.active.set(0);
    this.creating.set(false);
    this.newName.set('');
    this.newPhone.set('');
    this.triedSave.set(false);
  }
}
