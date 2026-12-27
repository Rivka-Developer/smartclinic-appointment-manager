// src/app/core/services/feedback.service.ts
// שליחת פנייה (תקלה / בעיה / רעיון) לשרת, שמעביר אותה במייל לתמיכה.

import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { FeedbackRequest } from '../models';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class FeedbackService {
  private http = inject(HttpClient);
  private readonly BASE = `${environment.apiUrl}/feedback`;

  send(request: FeedbackRequest): Observable<void> {
    return this.http.post<void>(this.BASE, request);
  }
}
