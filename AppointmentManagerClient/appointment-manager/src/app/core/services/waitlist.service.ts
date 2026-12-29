// src/app/core/services/waitlist.service.ts
// רשימת ההמתנה: הרישומים של הלקוחה (הרשמה והסרה), והרישומים בטווח ליומן המנהלת.
// המיילים נשלחים בשרת, ברקע, אחרי ביטול תור או שינוי משמרת.

import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map, tap } from 'rxjs';
import { AdminWaitlistEntryResponse, JoinWaitlistRequest, WaitlistEntryResponse } from '../models';
import { environment } from '../../../environments/environment';
import { toLocalDateStr } from '../utils/calendar.utils';

@Injectable({ providedIn: 'root' })
export class WaitlistService {
  private http = inject(HttpClient);
  private readonly BASE = `${environment.apiUrl}/waitlist`;

  /** הרישומים של הלקוחה המחוברת, מהיום והלאה */
  readonly mine = signal<WaitlistEntryResponse[]>([]);
  readonly mineLoading = signal(false);

  /**
   * טוען את הרישומים של הלקוחה. שגיאה לא מוצגת: פשוט לא רואים את הרשימה.
   * הרשימה מתאפסת לפני הטעינה, כדי שאחרי החלפת משתמשת לא יוצגו הרישומים של הקודמת.
   */
  loadMine(): void {
    this.mine.set([]);
    this.mineLoading.set(true);
    this.http.get<WaitlistEntryResponse[]>(`${this.BASE}/mine`).pipe(map(list => list.map(localDay))).subscribe({
      next: list => { this.mine.set(list); this.mineLoading.set(false); },
      error: () => this.mineLoading.set(false)
    });
  }

  /** הרשמה. אחרי הצלחה הרישום נוסף ל-mine */
  join(req: JoinWaitlistRequest): Observable<WaitlistEntryResponse> {
    return this.http.post<WaitlistEntryResponse>(this.BASE, req).pipe(
      map(localDay),
      tap(entry => this.mine.update(list => [...list, entry]))
    );
  }

  /** הסרה. אחרי הצלחה הרישום יורד מ-mine */
  leave(id: string): Observable<void> {
    return this.http.delete<void>(`${this.BASE}/${id}`).pipe(
      tap(() => this.mine.update(list => list.filter(e => e.id !== id)))
    );
  }

  /** מנהלת: כל הרישומים בטווח (כולל שני הקצוות, עד 42 ימים), עם פרטי הלקוחות */
  getAdminRange(from: Date, to: Date): Observable<AdminWaitlistEntryResponse[]> {
    const params = new HttpParams().set('from', toLocalDateStr(from)).set('to', toLocalDateStr(to));
    return this.http.get<AdminWaitlistEntryResponse[]>(`${this.BASE}/admin`, { params })
      .pipe(map(list => list.map(localDay)));
  }
}

/**
 * השרת מחזיר את היום כחצות UTC ("2026-12-31T00:00:00Z"). מחליפים לחצות מקומית בלי אזור זמן,
 * כדי ש-new Date() ייתן את אותו יום בכל אזור זמן.
 */
function localDay<T extends WaitlistEntryResponse>(e: T): T {
  return { ...e, date: `${e.date.substring(0, 10)}T00:00:00` };
}
