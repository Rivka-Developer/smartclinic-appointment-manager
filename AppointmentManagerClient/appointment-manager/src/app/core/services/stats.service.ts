// src/app/core/services/stats.service.ts
// סטטיסטיקות למנהלת. נטען רק כשנכנסים למסך (השרת שומר את התוצאה במטמון לכמה דקות).

import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { AdminStatsResponse } from '../models';
import { toLocalDateStr } from '../utils/calendar.utils';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class StatsService {
  private http = inject(HttpClient);

  /** from ו-to כוללים, עד 366 ימים */
  getAdminStats(from: Date, to: Date): Observable<AdminStatsResponse> {
    const params = new HttpParams().set('from', toLocalDateStr(from)).set('to', toLocalDateStr(to));
    return this.http.get<AdminStatsResponse>(`${environment.apiUrl}/admin/stats`, { params });
  }
}
