/**
 * סטטיסטיקות למנהלת – GET /api/admin/stats?from=&to=
 * השרת מחזיר דקות ומספרים גולמיים; האחוזים מחושבים במסך.
 * "תפוס" = סך משכי התורים שלא בוטלו (בלי ההפסקה שבין תורים), כמו במפת העומס ביומן.
 */

export interface StatsSummary {
  appointments: number;   // תורים שלא בוטלו
  cancelled: number;
  shiftMinutes: number;
  bookedMinutes: number;
  uniqueClients: number;
}

/** שעה אחת ביום אחד בשבוע, מצטבר על כל הטווח */
export interface HeatmapCell {
  dayOfWeek: number;      // 0 = ראשון ... 6 = שבת
  hour: number;           // 0–23
  shiftMinutes: number;
  bookedMinutes: number;
}

export interface TrendPoint {
  start: string;          // תחילת השבוע (ראשון) או החודש
  appointments: number;
  cancelled: number;
  shiftMinutes: number;
  bookedMinutes: number;
}

export interface AdminStatsResponse {
  from: string;
  to: string;
  summary: StatsSummary;
  heatmap: HeatmapCell[];
  trendUnit: 'week' | 'month';
  trend: TrendPoint[];
  clients: { new: number; returning: number };
  /** השעות שהכי פחות מתמלאות (עד 5), מהריקה ביותר */
  weakSlots: HeatmapCell[];
}
