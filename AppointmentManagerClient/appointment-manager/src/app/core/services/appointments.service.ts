// src/app/core/services/appointments.service.ts
// ─────────────────────────────────────────────────────────────────────────────
// שירות ניהול תורים.
//
// אחראי על כל התקשורת עם ה-API הקשורה לתורים:
//   - קבלת זמנים פנויים לתאריך
//   - קבלת אפשרויות מיקום תור
//   - קביעת תורים (ללקוח עצמו ולמנהלת עבור לקוח)
//   - שליפת היסטוריית תורים של לקוח
//   - ביטול תור
//   - שליפת תורים לצורך לוח שנה של מנהלת
//
// כולל Signals לשמירת המצב המשותף בין קומפוננטות.
// ─────────────────────────────────────────────────────────────────────────────

import { Injectable, signal, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  AdminDay,
  AppointmentRequest,
  AppointmentResponse,
  AvailableSlotsResponse,
  DayAvailability,
  DayLoad,
  StartTimeOption,
  WeekStartTimesResponse
} from '../models';
import { environment } from '../../../environments/environment';
import { toLocalDateStr, toLocalISOStr } from '../utils/calendar.utils';
import { loadSignal } from '../utils/signal.utils';

@Injectable({ providedIn: 'root' }) // singleton – נוצר פעם אחת לכל האפליקציה
export class AppointmentsService {
  private http = inject(HttpClient);  // לשליחת בקשות HTTP

  /** כתובת הבסיס של נקודות הקצה לתורים */
  private readonly BASE = `${environment.apiUrl}/appointments`;

  // ─── Signals (מצב משותף) ─────────────────────────────────────────────────

  /** רשימת התורים של הלקוח המחובר – מתעדכן בעת קריאה ל-loadMyAppointments() */
  readonly myAppointments = signal<AppointmentResponse[]>([]);

  /** האם מתבצעת כרגע בקשת HTTP? – לשליטה בתצוגת spinner */
  readonly loading = signal(false);

  /** תורים לצורך לוח שנה של מנהלת – מתעדכן בעת קריאה ל-loadAdminCalendar() */
  readonly adminCalendar = signal<AppointmentResponse[]>([]);

  // ─── נקודות קצה של לקוח ──────────────────────────────────────────────────

  /**
   * מקבל את הזמנים הפנויים ביום מסוים מנקודת המבט של הלקוח.
   * (זהה ל-getAvailableSlots, קיים לאחידות בשמות בין הדפים)
   *
   * @param date – התאריך הרצוי
   * @returns Observable עם רשימת הבלוקים הפנויים
   */
  getClientView(date: Date): Observable<AvailableSlotsResponse> {
    // HttpParams בונה query string: ?date=YYYY-MM-DD
    const params = new HttpParams().set('date', toLocalDateStr(date));
    return this.http.get<AvailableSlotsResponse>(`${this.BASE}/available-slots`, { params });
  }

  /**
   * מקבל לשבוע שלם את שעות ההתחלה שאפשר לקבוע בהן תור באורך durationMinutes.
   * GET /appointments/week-start-times?weekStart=YYYY-MM-DD&durationMinutes=30
   * קריאה אחת לכל השבוע (במקום קריאה לכל יום).
   *
   * @param weekStart       – תאריך כלשהו בשבוע (השרת מנרמל ליום ראשון)
   * @param durationMinutes – משך התור (5–120 בקפיצות של 5)
   */
  getWeekStartTimes(weekStart: Date, durationMinutes: number): Observable<WeekStartTimesResponse> {
    const params = new HttpParams()
      .set('weekStart', toLocalDateStr(weekStart))
      .set('durationMinutes', durationMinutes);
    return this.http.get<WeekStartTimesResponse>(`${this.BASE}/week-start-times`, { params });
  }

  /**
   * GET /appointments/admin-week?from&to (מנהלת בלבד) – משמרות וחלונות פנויים לכל יום בשבוע, בקריאה אחת
   */
  getAdminWeek(from: Date, to: Date): Observable<AdminDay[]> {
    const params = new HttpParams().set('from', toLocalDateStr(from)).set('to', toLocalDateStr(to));
    return this.http.get<AdminDay[]>(`${this.BASE}/admin-week`, { params });
  }

  /**
   * GET /appointments/day-load?from=YYYY-MM-DD&to=YYYY-MM-DD (מנהלת בלבד, עד 42 ימים)
   * עומס לכל יום – למפת העומס בלוח החודשי ביומן המנהלת.
   */
  getDayLoad(from: Date, to: Date): Observable<DayLoad[]> {
    const params = new HttpParams().set('from', toLocalDateStr(from)).set('to', toLocalDateStr(to));
    return this.http.get<DayLoad[]>(`${this.BASE}/day-load`, { params });
  }

  /**
   * GET /appointments/next-start-times?durationMinutes=30&count=3 (מנהלת בלבד)
   * השעה הראשונה בכל אחד מ-count הימים הקרובים שיש בהם מקום – לשיחת טלפון.
   */
  getNextStartTimes(durationMinutes: number, count = 3): Observable<StartTimeOption[]> {
    const params = new HttpParams().set('durationMinutes', durationMinutes).set('count', count);
    return this.http.get<StartTimeOption[]>(`${this.BASE}/next-start-times`, { params });
  }

  /**
   * GET /appointments/range-availability?from=YYYY-MM-DD&to=YYYY-MM-DD&durationMinutes=30
   * לכל יום בטווח (כולל שני הקצוות, עד 42 ימים): מצב ומספר השעות הפנויות – ללוח החודשי.
   */
  getRangeAvailability(from: Date, to: Date, durationMinutes: number): Observable<DayAvailability[]> {
    const params = new HttpParams()
      .set('from', toLocalDateStr(from))
      .set('to', toLocalDateStr(to))
      .set('durationMinutes', durationMinutes);
    return this.http.get<DayAvailability[]>(`${this.BASE}/range-availability`, { params });
  }

  /**
   * קובע תור עבור הלקוח המחובר.
   * POST /appointments/book
   * השרת שולף את פרטי הלקוח מה-JWT token.
   *
   * @param req – פרטי התור (זמן, משך; שם וטלפון ריקים כי הם מה-token)
   * @returns Observable עם הודעת אישור
   */
  book(req: AppointmentRequest): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.BASE}/book`, req);
  }

  /**
   * קובע תור עבור לקוח ספציפי (בשימוש מנהלת).
   * POST /appointments/book-for-client
   * המנהלת מספקת שם וטלפון ידנית.
   *
   * @param req – פרטי התור כולל שם וטלפון הלקוח
   * @returns Observable עם הודעת אישור
   */
  bookForClient(req: AppointmentRequest): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.BASE}/book-for-client`, req);
  }

  /**
   * מקבל את היסטוריית התורים של הלקוח המחובר.
   * GET /appointments/my-history
   *
   * @returns Observable עם רשימת כל התורים (עבר ועתיד)
   */
  getMyHistory(): Observable<AppointmentResponse[]> {
    return this.http.get<AppointmentResponse[]>(`${this.BASE}/my-history`);
  }

  /**
   * טוען את תורי הלקוח ושומר אותם ב-Signal myAppointments.
   * מנהל loading state לתצוגת spinner.
   * נקרא מ-MyAppointmentsComponent ב-ngOnInit.
   */
  loadMyAppointments(): void {
    loadSignal(this.getMyHistory(), this.myAppointments, this.loading);
  }

  // ─── ביטול תור (משותף ללקוח ומנהלת) ────────────────────────────────────

  /**
   * מבטל תור לפי מזהה.
   * DELETE /appointments/:id
   *
   * אחרי הביטול השרת שולח מייל לממתינות ליום הזה (אם התפנה מקום שמתאים להן).
   *
   * @param id             – מזהה ייחודי של התור
   * @param notifyWaitlist – מנהלת בלבד: false = בלי מייל לממתינות. אצל הלקוחה השרת שולח תמיד
   * @returns Observable ריק (void)
   */
  cancel(id: string, notifyWaitlist = true): Observable<void> {
    const params = notifyWaitlist ? undefined : new HttpParams().set('notifyWaitlist', false);
    return this.http.delete<void>(`${this.BASE}/${id}`, { params });
  }

  // ─── נקודות קצה של מנהלת ────────────────────────────────────────────────

  /**
   * מקבל את כל התורים בטווח תאריכים לצורך לוח שנה של מנהלת.
   * GET /appointments/admin-calendar?start=...&end=...
   *
   * @param start – תחילת הטווח (ISO datetime)
   * @param end   – סוף הטווח (ISO datetime)
   * @returns Observable עם רשימת כל התורים בטווח
   */
  getAdminCalendar(start: Date, end: Date): Observable<AppointmentResponse[]> {
    const params = new HttpParams()
      .set('start', toLocalISOStr(start)) // פורמט ISO ללא timezone
      .set('end', toLocalISOStr(end));
    return this.http.get<AppointmentResponse[]>(`${this.BASE}/admin-calendar`, { params });
  }

  /**
   * טוען את לוח השנה של המנהלת ושומר ב-Signal adminCalendar.
   *
   * @param start – תחילת השבוע
   * @param end   – סוף השבוע
   */
  loadAdminCalendar(start: Date, end: Date): void {
    loadSignal(this.getAdminCalendar(start, end), this.adminCalendar, this.loading);
  }
}
