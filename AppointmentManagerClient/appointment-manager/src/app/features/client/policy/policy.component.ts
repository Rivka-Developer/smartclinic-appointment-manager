import { Component, inject, ChangeDetectionStrategy } from '@angular/core';
import { Router } from '@angular/router';

import { I18nService } from '../../../core/i18n/i18n.service';
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-policy',
  standalone: true,
  templateUrl: './policy.component.html',
  styleUrls: ['./policy.component.css']
})
export class PolicyComponent {
  readonly t = inject(I18nService).t;
  private router = inject(Router);

  back(): void {
    this.router.navigate(['/client/home']);
  }
}
