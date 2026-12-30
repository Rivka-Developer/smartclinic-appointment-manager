// src/app/shared/components/feedback-dialog/feedback-dialog.component.ts
// ─────────────────────────────────────────────────────────────────────────────
// חלון "נשמח לשמוע ממך" – פנייה מתוך האתר (תקלה / בעיה / רעיון).
// הפנייה נשלחת לשרת, שמעביר אותה במייל לתמיכה – בלי לפתוח תוכנת מייל.
// משתמשת מחוברת: השם והמייל נלקחים מהחשבון בצד השרת.
// אורחת: אפשר (לא חובה) להשאיר שם ומייל לחזרה.
// @Output closed – נפלט בסגירה (✕, Escape, לחיצה על הרקע, או "סגירה" אחרי הצלחה)
// ─────────────────────────────────────────────────────────────────────────────

import {
  ChangeDetectionStrategy, Component, ElementRef, EventEmitter, HostListener,
  Output, afterNextRender, computed, inject, signal, viewChild
} from '@angular/core';
import { I18nService } from '../../../core/i18n/i18n.service';
import { AuthService } from '../../../core/services/auth.service';
import { FeedbackService } from '../../../core/services/feedback.service';
import { FeedbackType } from '../../../core/models';
import { IconComponent } from '../icon/icon.component';

const MAX_LENGTH = 2000;

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-feedback-dialog',
  standalone: true,
  imports: [IconComponent],
  templateUrl: './feedback-dialog.component.html',
  styleUrls: ['./feedback-dialog.component.scss']
})
export class FeedbackDialogComponent {
  @Output() closed = new EventEmitter<void>();

  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;
  readonly auth = inject(AuthService);
  private readonly feedback = inject(FeedbackService);

  readonly maxLength = MAX_LENGTH;
  readonly types: { key: FeedbackType; icon: string }[] = [
    { key: 'Bug', icon: 'exclamation-circle' },
    { key: 'Problem', icon: 'question-circle' },
    { key: 'Suggestion', icon: 'light-bulb' }
  ];

  readonly type = signal<FeedbackType>('Bug');
  readonly message = signal('');
  readonly name = signal('');
  readonly email = signal('');
  readonly website = signal(''); // honeypot
  readonly sending = signal(false);
  readonly sent = signal(false);
  readonly error = signal<string | null>(null);

  readonly canSend = computed(() =>
    !this.sending() && this.message().trim().length > 0 && this.message().length <= MAX_LENGTH);

  readonly counter = computed(() =>
    this.i18n.format(this.t().beta.counter, { count: this.message().length, max: MAX_LENGTH }));

  private readonly textarea = viewChild<ElementRef<HTMLTextAreaElement>>('messageBox');

  constructor() {
    afterNextRender(() => this.textarea()?.nativeElement.focus());
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (!this.sending()) this.closed.emit();
  }

  chooseType(type: FeedbackType): void {
    this.type.set(type);
    this.textarea()?.nativeElement.focus();
  }

  read(event: Event): string {
    return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
  }

  submit(): void {
    if (!this.canSend()) return;
    this.sending.set(true);
    this.error.set(null);

    const guest = !this.auth.isLoggedIn();
    this.feedback.send({
      type: this.type(),
      message: this.message().trim(),
      contactName: guest ? this.name().trim() || undefined : undefined,
      contactEmail: guest ? this.email().trim() || undefined : undefined,
      pageUrl: window.location.href,
      language: this.i18n.lang(),
      website: this.website() || undefined
    }).subscribe({
      next: () => {
        this.sending.set(false);
        this.sent.set(true);
      },
      error: (err) => {
        this.sending.set(false);
        this.error.set(this.i18n.errorText(err, this.t().beta.sendError));
      }
    });
  }
}
