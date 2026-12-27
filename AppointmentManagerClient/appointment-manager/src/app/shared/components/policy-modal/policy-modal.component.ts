import { Component, output, ChangeDetectionStrategy, inject } from '@angular/core';

import { I18nService } from '../../../core/i18n/i18n.service';
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-policy-modal',
  standalone: true,
  templateUrl: './policy-modal.component.html',
  styleUrls: ['./policy-modal.component.css']
})
export class PolicyModalComponent {
  readonly t = inject(I18nService).t;
  accepted = output<void>();
}
