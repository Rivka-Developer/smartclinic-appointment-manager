// src/app/core/services/announcements.service.ts
// הודעות כלליות: ההודעות הפעילות ללקוחה, וניהול ההודעות למנהלת.
// בלי polling – ההודעות נטענות כשנכנסים למסך (השרת שומר אותן במטמון).

import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  AdminAnnouncementResponse, AdminAnnouncementsResponse, AnnouncementResponse,
  CreateAnnouncementRequest, UpdateAnnouncementRequest
} from '../models';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class AnnouncementsService {
  private http = inject(HttpClient);
  private readonly BASE = `${environment.apiUrl}/announcements`;

  /** ההודעות שמוצגות היום ללקוחות */
  readonly active = signal<AnnouncementResponse[]>([]);

  /** טוען את ההודעות הפעילות. שגיאה לא מוצגת – פשוט אין באנר */
  loadActive(): void {
    this.http.get<AnnouncementResponse[]>(this.BASE).subscribe({
      next: list => this.active.set(list),
      error: () => { /* לא קריטי – הדף עובד גם בלי הודעות */ }
    });
  }

  // ── מנהלת ──────────────────────────────────────────────────────────────────

  getAdmin(): Observable<AdminAnnouncementsResponse> {
    return this.http.get<AdminAnnouncementsResponse>(`${this.BASE}/admin`);
  }

  create(req: CreateAnnouncementRequest): Observable<AdminAnnouncementResponse> {
    return this.http.post<AdminAnnouncementResponse>(`${this.BASE}/admin`, req);
  }

  update(id: string, req: UpdateAnnouncementRequest): Observable<AdminAnnouncementResponse> {
    return this.http.put<AdminAnnouncementResponse>(`${this.BASE}/admin/${id}`, req);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.BASE}/admin/${id}`);
  }

  sendEmail(id: string): Observable<AdminAnnouncementResponse> {
    return this.http.post<AdminAnnouncementResponse>(`${this.BASE}/admin/${id}/send-email`, {});
  }
}
