/** בקשה לקביעת תור חדש – נשלחת ב-POST /appointments/book */
import { WorkShiftResponse } from './work-shift';

export interface AppointmentRequest {
  /** מועד התחלת התור בפורמט ISO (למשל "2025-06-01T10:00:00") */
  startTime: string;
  /** משך התור בדקות */
  durationMinutes: number;
  /** שם הלקוח (ריק כשהלקוח מזמין בעצמו, ממולא כשמנהל מזמין) */
  clientName: string;
  /** טלפון הלקוח (ריק כשהלקוח מזמין בעצמו) */
  clientPhone: string;
}

/**
 * סטטוס אפשרי של תור:
 * - `Scheduled` = מתוכנן (טרם התקיים)
 * - `Cancelled`  = בוטל
 * - `Completed`  = הושלם
 */
export type AppointmentStatus = 'Scheduled' | 'Cancelled' | 'Completed';

/** נתוני תור כפי שמוחזרים מהשרת */
export interface AppointmentResponse {
  /** מזהה ייחודי של התור (GUID) */
  id: string;
  /** זמן התחלה בפורמט ISO */
  startTime: string;
  /** זמן סיום בפורמט ISO (מחושב מ-startTime + durationMinutes) */
  endTime: string;
  /** משך התור בדקות */
  durationMinutes: number;
  /** סטטוס נוכחי של התור */
  status: AppointmentStatus;
  /** שם הלקוח */
  clientName: string;
  /** טלפון הלקוח */
  clientPhone: string;
}

/**
 * בלוק זמן פנוי יחיד – חלק מרשימת הזמנים הזמינים ביום מסוים.
 * בלוק הוא פרק זמן רציף שבו ניתן לקבוע תור.
 */
export interface TimeBlockDto {
  /** שעת תחילת הבלוק (פורמט ISO או "HH:mm:ss") */
  start: string;
  /** שעת סיום הבלוק */
  end: string;
  /** אורך הבלוק בדקות (end - start) */
  durationMinutes: number;
  /** משך מקסימלי מותר לתור בבלוק זה (0 = ללא הגבלה) */
  maxAllowedDuration: number;
  /** רשימת משכים תקפים לבחירה (למשל [15, 30, 45, 60]) */
  validDurations: number[];
  /** הבלוק בתוך משמרת פרטית (ביומן המנהלת בלבד) */
  isPrivate?: boolean;
}

/** תשובת השרת לשאילתת זמנים פנויים לתאריך מסוים */
export interface AvailableSlotsResponse {
  /** התאריך שנשאל עליו (פורמט "YYYY-MM-DD") */
  date: string;
  /** רשימת הבלוקים הפנויים באותו יום */
  freeBlocks: TimeBlockDto[];
}

// ─── לוח שבועי לקביעת תור (GET /appointments/week-start-times) ─────────────

/** מצב יום מבחינת קביעת תור */
export type DayBookingStatus = 'Open' | 'Full' | 'Past' | 'BookingClosed' | 'Weekend' | 'NoShifts';

/** חלק היום של שעת התחלה */
export type DayPart = 'Morning' | 'Evening';

/** שעת התחלה אחת שאפשר ללחוץ עליה */
export interface StartTimeOption {
  /** תאריך ושעה בפורמט ISO מקומי, בלי אזור זמן ("2026-12-27T09:00:00") */
  start: string;
  part: DayPart;
  /** צמודה לתחילת או לסוף רווח פנוי – לא משאירה חור ביומן */
  isRecommended: boolean;
}

/** יום אחד בלוח השבועי */
export interface DayStartTimes {
  date: string;
  status: DayBookingStatus;
  times: StartTimeOption[];
  /** יש משמרת בבוקר, אבל המשך ארוך מהמקסימום של הבוקר */
  morningExceedsMax: boolean;
  /** יש משמרת בערב, אבל המשך ארוך מהמקסימום של הערב */
  eveningExceedsMax: boolean;
}

/** תשובה לשבוע שלם */
export interface WeekStartTimesResponse {
  weekStart: string;
  durationMinutes: number;
  morningMaxDuration: number;
  eveningMaxDuration: number;
  /** TimeSpan "HH:mm:ss" */
  eveningStartTime: string;
  lateBookingCutoffHour: number;
  /** 7 ימים, ראשון עד שבת */
  days: DayStartTimes[];
  /** כשאין אף שעה בשבוע: השעה הקרובה ביותר בשבועות הבאים */
  nextAvailable: string | null;
  /** כשאין אף שעה בשבוע: המשך הארוך ביותר (קצר מהמבוקש) שנכנס השבוע */
  maxDurationThisWeek: number | null;
}

/** סיכום יום אחד ללוח החודשי (GET /appointments/range-availability) */
export interface DayAvailability {
  /** תאריך בפורמט ISO מקומי ("2026-12-27T00:00:00") */
  date: string;
  status: DayBookingStatus;
  /** כמה שעות התחלה פנויות יש ביום למשך המבוקש (אותו מספר כמו בלוח השבועי) */
  freeCount: number;
}

/** יום ביומן המנהלת: משמרות וחלונות פנויים (GET /appointments/admin-week) */
export interface AdminDay {
  /** התאריך (ISO) */
  date: string;
  /** המשמרות ביום, ממוינות לפי שעת התחלה */
  shifts: WorkShiftResponse[];
  /** החלונות הפנויים ביום */
  freeBlocks: TimeBlockDto[];
}

/** עומס של יום אחד ביומן המנהלת (GET /appointments/day-load) */
export interface DayLoad {
  /** התאריך (ISO) */
  date: string;
  /** סך דקות המשמרות ביום (0 = אין משמרת) */
  shiftMinutes: number;
  /** סך דקות התורים הפעילים */
  bookedMinutes: number;
  /** מספר התורים הפעילים */
  appointmentCount: number;
}
