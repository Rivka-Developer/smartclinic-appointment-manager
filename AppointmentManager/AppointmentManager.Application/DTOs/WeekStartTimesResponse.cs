// =====================================
// קובץ: WeekStartTimesResponse.cs
// שכבה: Application → DTOs
// תפקיד: תשובת GET api/appointments/week-start-times.
//         כל השבוע בקריאה אחת: לכל יום מצב ורשימת שעות התחלה מוכנות ללחיצה.
//         DayStartTimes בנוי ליום בודד, כך שאפשר להשתמש בו גם לתצוגה חודשית בעתיד.
// =====================================

namespace AppointmentManager.Application.DTOs;

/// <summary>מצב יום מבחינת קביעת תור.</summary>
public enum DayBookingStatus
{
    /// <summary>יש שעות פנויות למשך המבוקש</summary>
    Open,
    /// <summary>יש משמרות, אבל אין שעה שמתאימה למשך המבוקש</summary>
    Full,
    /// <summary>היום כבר עבר</summary>
    Past,
    /// <summary>הרישום ליום זה נסגר (אחרי שעת הסגירה של היום הקודם)</summary>
    BookingClosed,
    /// <summary>שישי או שבת</summary>
    Weekend,
    /// <summary>אין משמרות ביום זה</summary>
    NoShifts
}

/// <summary>חלק היום של שעת ההתחלה.</summary>
public enum DayPart
{
    Morning,
    Evening
}

/// <summary>שעת התחלה אחת שאפשר ללחוץ עליה.</summary>
/// <param name="Start">תאריך ושעת ההתחלה</param>
/// <param name="Part">בוקר או ערב</param>
/// <param name="IsRecommended">true = צמודה לתחילת או לסוף רווח פנוי (לא משאירה חור)</param>
public record StartTimeOption(DateTime Start, DayPart Part, bool IsRecommended);

/// <summary>יום אחד בלוח.</summary>
/// <param name="MorningExceedsMax">יש משמרת בבוקר, אבל המשך המבוקש ארוך מהמקסימום של הבוקר</param>
/// <param name="EveningExceedsMax">יש משמרת בערב, אבל המשך המבוקש ארוך מהמקסימום של הערב</param>
public record DayStartTimes(
    DateTime Date,
    DayBookingStatus Status,
    List<StartTimeOption> Times,
    bool MorningExceedsMax,
    bool EveningExceedsMax);

/// <summary>תשובה לשבוע שלם.</summary>
/// <param name="WeekStart">יום ראשון של השבוע</param>
/// <param name="Days">7 ימים, ראשון עד שבת</param>
/// <param name="NextAvailable">כשאין אף שעה בשבוע: השעה הקרובה ביותר בשבועות הבאים (עד 8 שבועות), אחרת null</param>
/// <param name="MaxDurationThisWeek">כשאין אף שעה בשבוע: המשך הארוך ביותר (קצר מהמבוקש) שיש לו שעה השבוע, אחרת null</param>
public record WeekStartTimesResponse(
    DateTime WeekStart,
    int DurationMinutes,
    int MorningMaxDuration,
    int EveningMaxDuration,
    TimeSpan EveningStartTime,
    int LateBookingCutoffHour,
    List<DayStartTimes> Days,
    DateTime? NextAvailable,
    int? MaxDurationThisWeek);
