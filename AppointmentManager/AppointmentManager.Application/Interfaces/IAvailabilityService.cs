// =====================================
// קובץ: IAvailabilityService.cs
// שכבה: Application → Interfaces
// תפקיד: מגדיר "חוזה" לשירות בדיקת זמינות - הלב האלגוריתמי של המערכת.
//         שירות זה אחראי לחישוב:
//         1. אילו חלונות זמן פנויים ביום?
//         2. היכן בדיוק ניתן לשבץ תור ממשך מסוים?
//         3. האם חלון זמן ספציפי פנוי לתור?
//         המימוש האמיתי ב-Services/AvailabilityService.cs.
// =====================================

using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using AppointmentManager.Application.DTOs;
using AppointmentManager.Domain.Common;
using AppointmentManager.Domain.Entities;

namespace AppointmentManager.Application.Interfaces
{
    /// <summary>
    /// חוזה לשירות חישוב זמינות תורים.
    /// </summary>
    public interface IAvailabilityService
    {
        /// <summary>
        /// מחשב ומחזיר את כל חלונות הזמן הפנויים ביום ספציפי.
        /// לוקח בחשבון: משמרות + תורים קיימים + באפר + MinGap + שעת "עכשיו".
        /// </summary>
        Task<Result<AvailableSlotsResponse>> GetAvailableSlotsAsync(DateTime date);

        /// <summary>
        /// מחזיר לשבוע שלם (ראשון עד שבת) את שעות ההתחלה שאפשר לקבוע בהן תור באורך durationMinutes.
        /// כשאין אף שעה בשבוע: גם השעה הקרובה ביותר (עד 8 שבועות) והמשך הארוך ביותר שנכנס השבוע.
        /// </summary>
        /// <param name="weekStart">תאריך כלשהו בשבוע (מנורמל ליום ראשון)</param>
        Task<Result<WeekStartTimesResponse>> GetWeekStartTimesAsync(DateTime weekStart, int durationMinutes, bool ignoreBookingCutoff = false, bool includePrivateShifts = false);

        /// <summary>
        /// מחזיר לכל יום בטווח (כולל שני הקצוות) את מצבו ואת מספר השעות הפנויות למשך המבוקש - ללוח החודשי.
        /// הטווח מוגבל ל-MaxRangeDays ימים.
        /// </summary>
        Task<Result<List<DayAvailability>>> GetRangeAvailabilityAsync(DateTime from, DateTime to, int durationMinutes, bool ignoreBookingCutoff = false, bool includePrivateShifts = false);

        /// <summary>
        /// לכל יום בטווח: דקות משמרת, דקות תפוסות ומספר תורים – למפת העומס ביומן המנהלת.
        /// </summary>
        Task<Result<List<DayLoad>>> GetDayLoadAsync(DateTime from, DateTime to);

        /// <summary>
        /// לכל יום בטווח: המשמרות והחלונות הפנויים – ליומן המנהלת, בקריאה אחת לכל השבוע.
        /// </summary>
        Task<Result<List<AdminDay>>> GetAdminDaysAsync(DateTime from, DateTime to);

        /// <summary>
        /// השעות הפנויות הקרובות מעכשיו: השעה הראשונה בכל אחד מ-count הימים הקרובים שיש בהם מקום.
        /// </summary>
        Task<Result<List<StartTimeOption>>> GetNextStartTimesAsync(int durationMinutes, int count, bool ignoreBookingCutoff = false, bool includePrivateShifts = false);

        /// <summary>
        /// יום אחד מתוך נתונים שכבר נשלפו (ללא גישה לבסיס הנתונים): מצב היום ושעות ההתחלה
        /// החוקיות למשך המבוקש. אותו חישוב של הלוח השבועי, ולכן כל שעה כאן עוברת גם את בדיקת ההזמנה.
        /// רשימת ההמתנה משתמשת בו כדי לדעת אם התפנה מקום שמתאים למשך של כל ממתינה.
        /// </summary>
        DayStartTimes BuildDayStartTimes(
            DateTime date,
            IReadOnlyCollection<WorkShift> dayShifts,
            IReadOnlyCollection<Appointment> dayApps,
            SystemSettings settings, int durationMinutes, DateTime now, bool ignoreBookingCutoff = false);

        /// <summary>
        /// מחשב את חלונות הזמן הפנויים מתוך משמרות ותורים קיימים.
        /// זהו האלגוריתם הבסיסי שכל שאר המתודות מסתמכות עליו.
        /// נחשף בממשק כדי לאפשר שימוש ישיר ובדיקות יחידה.
        /// </summary>
        /// <param name="shifts">רשימת משמרות (יכולות לחפוף, יאוחדו אוטומטית)</param>
        /// <param name="apps">רשימת תורים קיימים</param>
        /// <param name="settings">הגדרות מערכת (BufferTime, MinGapSize)</param>
        /// <param name="notBefore">אם נמסר - מסנן בלוקים שמסתיימים לפני זמן זה</param>
        List<TimeBlock> CalculateFreeBlocks(IEnumerable<WorkShift> shifts, IEnumerable<Appointment> apps, SystemSettings settings, DateTime? notBefore = null);

        /// <summary>
        /// מחשב ומאחד בלוקי זמן תפוסים לתצוגת לקוח.
        /// מחבר תורים חופפים + באפרים לגושים רציפים.
        /// </summary>
        List<TimeBlock> CalculateMergedBusyBlocks(IEnumerable<Appointment> apps, SystemSettings settings);

        /// <summary>
        /// מחשב אפשרויות שיבוץ עבור בלוק ספציפי שהמשתמש בחר.
        /// </summary>
        /// <param name="selectedBlockStart">שעת ההתחלה של הבלוק שנבחר</param>
        Task<Result<PlacementOptionsResponse>> GetPlacementOptionsForBlockAsync(DateTime date, int durationMinutes, TimeSpan selectedBlockStart);

        /// <summary>
        /// בודק האם חלון זמן ספציפי פנוי לתור ממשך מסוים.
        /// בודק גם שאין "חורים קטנים" (SmallGap) לפני/אחרי.
        /// </summary>
        /// <param name="includePrivateShifts">true = מנהלת (גם משמרות פרטיות), false = לקוחה</param>
        Task<Result> IsSlotAvailableAsync(DateTime start, int durationMinutes, bool includePrivateShifts);
    }
}
