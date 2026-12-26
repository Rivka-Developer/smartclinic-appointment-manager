// src/app/core/services/users.service.ts
// ─────────────────────────────────────────────────────────────────────────────
// שירות ניהול משתמשים (לקוחות).
//
// אחראי על:
//   - שליפת רשימת כל הלקוחות הרשומים (למנהלת)
//   - שמירת הרשימה ב-Signal לגישה מהירה
//   - שליפת היסטוריית תורים של לקוח ספציפי
//
// משמש בעיקר ב-ClientsComponent (דף ניהול לקוחות של המנהלת).
// ─────────────────────────────────────────────────────────────────────────────

import { Injectable, signal, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { EMPTY, Observable } from 'rxjs';
import { expand, reduce } from 'rxjs/operators';
import { UserResponse, UserHistoryResponse, CreateClientRequest } from '../models';
import { environment } from '../../../environments/environment';
import { loadSignal } from '../utils/signal.utils';

/**
 * מבנה תשובה מדופדפת מהשרת.
 * השרת מחזיר רשימות בפורמט זה עם מידע על דפדוף.
 * T = סוג הפריטים (לדוגמה UserResponse)
 */
interface PagedResult<T> {
  items: T[];         // מערך הפריטים בדף הנוכחי
  totalCount: number; // סה"כ פריטים בכל הדפים
  pageNumber: number; // מספר הדף הנוכחי (מ-1)
  pageSize: number;   // גודל דף (כמה פריטים בכל דף)
}

/** הגודל המרבי של דף שהשרת מאפשר */
const CLIENTS_PAGE_SIZE = 100;

@Injectable({ providedIn: 'root' })
export class UsersService {
  private http = inject(HttpClient);

  /** כתובת הבסיס של נקודות הקצה למשתמשים */
  private readonly BASE = `${environment.apiUrl}/users`;

  /** רשימת הלקוחות הרשומים – מתעדכן בעת קריאה ל-loadClients() */
  readonly clients = signal<UserResponse[]>([]);

  /** האם מתבצעת כרגע בקשת HTTP? – לשליטה בתצוגת spinner */
  readonly loading = signal(false);

  /**
   * מקבל את רשימת כל הלקוחות הרשומים.
   * GET /users/clients?pageNumber=N&pageSize=100
   *
   * השרת מחזיר דף אחד בכל פעם (עד 100), ולכן מבקשים דפים עד שמגיעים לסך הכול (totalCount).
   * כך גם החיפוש בדף הלקוחות וגם בחירת לקוחה בקביעת תור רואים את כולן, לא רק את ה-20 הראשונות.
   *
   * @returns Observable עם מערך פרטי כל הלקוחות
   */
  getAllClients(): Observable<UserResponse[]> {
    const page = (n: number) => this.http.get<PagedResult<UserResponse>>(
      `${this.BASE}/clients`, { params: { pageNumber: n, pageSize: CLIENTS_PAGE_SIZE } });

    return page(1).pipe(
      expand(r => r.pageNumber * r.pageSize < r.totalCount && r.items.length > 0 ? page(r.pageNumber + 1) : EMPTY),
      reduce((all, r) => all.concat(r.items), [] as UserResponse[])
    );
  }

  /**
   * טוען את רשימת הלקוחות ושומר ב-Signal clients.
   * מנהל loading state לתצוגת spinner.
   * נקרא מ-ClientsComponent ב-ngOnInit.
   */
  loadClients(): void {
    loadSignal(this.getAllClients(), this.clients, this.loading);
  }

  /**
   * מקבל את היסטוריית התורים המלאה של לקוח ספציפי.
   * GET /users/:id/history
   *
   * @param id – מזהה הלקוח (GUID)
   * @returns Observable עם פרטי הלקוח וכל תוריו
   */
  getClientHistory(id: string): Observable<UserHistoryResponse> {
    return this.http.get<UserHistoryResponse>(`${this.BASE}/${id}/history`);
  }

  /**
   * מוחק לקוח ואת כל התורים שלו לצמיתות.
   * DELETE /users/:id
   *
   * @param id – מזהה הלקוח (GUID)
   */
  deleteUser(id: string): Observable<void> {
    return this.http.delete<void>(`${this.BASE}/${id}`);
  }

  /**
   * מוסיף לקוחה מראש (שם + טלפון). רק לקוחה שנוספה כך יכולה להירשם בעצמה.
   * POST /users/clients
   *
   * @param body – שם וטלפון הלקוחה
   */
  createClient(body: CreateClientRequest): Observable<UserResponse> {
    return this.http.post<UserResponse>(`${this.BASE}/clients`, body);
  }
}
