// src/app/features/admin/settings/settings.component.ts
// ─────────────────────────────────────────────────────────────────────────────
// מסך הגדרות (מנהלת בלבד): חוקי קביעת התורים ופרטי העסק.
//
// הטופס נטען מ-GET /settings ונשמר ב-PUT /settings. השרת מנקה את המטמון שלו
// אחרי השמירה, ולכן השינוי חל מיד על השעות שהלקוחות רואות.
// שעת סגירת הרישום קבועה בשרת ומוצגת לקריאה בלבד.
// ─────────────────────────────────────────────────────────────────────────────

import { Component, ChangeDetectionStrategy, DestroyRef, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { SettingsService } from '../../../core/services/settings.service';
import { SnackService } from '../../../core/services/snack.service';
import { SystemSettingsDto } from '../../../core/models';
import { I18nService } from '../../../core/i18n/i18n.service';
import { SpinnerComponent } from '../../../shared/components/spinner/spinner.component';

/** ערכי הטופס. שעת הערב בפורמט "HH:mm" של input[type=time] */
interface SettingsForm {
  businessName: string;
  adminContactEmail: string;
  eveningStartTime: string;
  morningMaxDuration: number;
  eveningMaxDuration: number;
  bufferTime: number;
  minGapSize: number;
  cancellationDeadlineHours: number;
}

/** טווחים מותרים – כמו בשרת (SystemSettingsDto), ומשכי תור עד 120 כמו BookingRules */
const LIMITS = {
  maxDuration:  { min: 5, max: 120 },
  bufferTime:   { min: 0, max: 60 },
  minGapSize:   { min: 0, max: 120 },
  cancellation: { min: 0, max: 168 },
};

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-settings',
  standalone: true,
  imports: [FormsModule, SpinnerComponent],
  templateUrl: './settings.component.html',
  styleUrls: ['./settings.component.css']
})
export class SettingsComponent implements OnInit {
  private settingsService = inject(SettingsService);
  private snack           = inject(SnackService);
  private destroyRef      = inject(DestroyRef);
  readonly i18n           = inject(I18nService);
  readonly t              = this.i18n.t;

  readonly limits = LIMITS;

  loading = signal(true);
  failed  = signal(false);
  saving  = signal(false);

  /** ההגדרות כפי שנטענו מהשרת – בסיס להשוואה ("יש שינויים") ולשדות לקריאה בלבד */
  private original = signal<SystemSettingsDto | null>(null);
  form = signal<SettingsForm | null>(null);

  /** שעת סגירת הרישום ("23:00"), לקריאה בלבד */
  readonly cutoffLabel = computed(() => {
    const h = this.original()?.lateBookingCutoffHour ?? 23;
    return `${String(h).padStart(2, '0')}:00`;
  });

  readonly dirty = computed(() => {
    const o = this.original(), f = this.form();
    return !!o && !!f && JSON.stringify(toForm(o)) !== JSON.stringify(f);
  });

  /** הודעת השגיאה הראשונה בטופס, או null כשהכל תקין */
  readonly error = computed(() => {
    const f = this.form();
    if (!f) return null;
    const msg = this.t().settings.invalid;
    if (!f.businessName.trim()) return msg.nameRequired;
    if (f.businessName.trim().length > 100) return msg.nameTooLong;
    if (f.adminContactEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.adminContactEmail.trim()))
      return msg.emailInvalid;
    if (!/^\d{2}:\d{2}$/.test(f.eveningStartTime)) return msg.eveningRequired;
    if (!inRange(f.morningMaxDuration, LIMITS.maxDuration) || !inRange(f.eveningMaxDuration, LIMITS.maxDuration))
      return msg.durationRange;
    if (f.morningMaxDuration % 5 || f.eveningMaxDuration % 5) return msg.durationStep;
    if (!inRange(f.bufferTime, LIMITS.bufferTime)) return msg.bufferRange;
    if (!inRange(f.minGapSize, LIMITS.minGapSize)) return msg.minGapRange;
    if (!inRange(f.cancellationDeadlineHours, LIMITS.cancellation)) return msg.cancelRange;
    return null;
  });

  ngOnInit(): void { this.load(); }

  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.settingsService.get().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: s => { this.original.set(s); this.form.set(toForm(s)); this.loading.set(false); },
      error: () => { this.loading.set(false); this.failed.set(true); }
    });
  }

  /** עדכון שדה אחד בטופס */
  set<K extends keyof SettingsForm>(key: K, value: SettingsForm[K]): void {
    this.form.update(f => f ? { ...f, [key]: value } : f);
  }

  /** שדה מספרי: ריק נשמר כ-NaN כדי שהבדיקה תתפוס אותו */
  setNumber(key: keyof SettingsForm, value: string | number): void {
    this.set(key, (value === '' || value === null ? NaN : Number(value)) as never);
  }

  reset(): void {
    const o = this.original();
    if (o) this.form.set(toForm(o));
  }

  save(): void {
    const o = this.original(), f = this.form();
    if (!o || !f || this.error() || this.saving()) return;

    const dto: SystemSettingsDto = {
      ...o,
      businessName: f.businessName.trim(),
      adminContactEmail: f.adminContactEmail.trim(),
      eveningStartTime: `${f.eveningStartTime}:00`,
      morningMaxDuration: f.morningMaxDuration,
      eveningMaxDuration: f.eveningMaxDuration,
      bufferTime: f.bufferTime,
      minGapSize: f.minGapSize,
      cancellationDeadlineHours: f.cancellationDeadlineHours,
    };

    this.saving.set(true);
    this.settingsService.update(dto).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.original.set(dto);
        this.form.set(toForm(dto));
        this.saving.set(false);
        this.snack.success(this.t().settings.saved);
      },
      error: () => { this.saving.set(false); this.snack.error(this.t().settings.saveFailed); }
    });
  }

  /** אזהרת הדפדפן כשסוגרים את הלשונית עם שינויים שלא נשמרו */
  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.dirty()) event.preventDefault();
  }
}

function toForm(s: SystemSettingsDto): SettingsForm {
  return {
    businessName: s.businessName ?? '',
    adminContactEmail: s.adminContactEmail ?? '',
    eveningStartTime: (s.eveningStartTime ?? '16:00:00').substring(0, 5),
    morningMaxDuration: s.morningMaxDuration,
    eveningMaxDuration: s.eveningMaxDuration,
    bufferTime: s.bufferTime,
    minGapSize: s.minGapSize,
    cancellationDeadlineHours: s.cancellationDeadlineHours ?? 0,
  };
}

function inRange(v: number, r: { min: number; max: number }): boolean {
  return Number.isInteger(v) && v >= r.min && v <= r.max;
}
