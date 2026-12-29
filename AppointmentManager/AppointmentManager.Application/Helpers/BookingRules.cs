// =====================================
// קובץ: BookingRules.cs
// שכבה: Application → Helpers
// תפקיד: מקור אמת אחד לכללי קביעת תור.
//         גם בדיקת ההזמנה (AppointmentService / IsSlotAvailableAsync) וגם רשימת
//         השעות השבועית (GetWeekStartTimesAsync) משתמשות בפונקציות האלה,
//         כך שכל שעה שמוצגת ללקוחה תעבור גם את בדיקת ההזמנה.
// =====================================

using AppointmentManager.Application.DTOs;
using AppointmentManager.Domain.Common;
using AppointmentManager.Domain.Entities;

namespace AppointmentManager.Application.Helpers;

public static class BookingRules
{
    /// <summary>משך מינימלי ומקסימלי שהלקוחה יכולה לבחור, בקפיצות של 5 דקות.</summary>
    public const int MinDuration = 5;
    public const int MaxDuration = 120;
    public const int DurationStep = 5;

    /// <summary>האם השעה נחשבת "ערב" לפי ההגדרות.</summary>
    public static bool IsEvening(TimeSpan timeOfDay, SystemSettings settings) =>
        timeOfDay >= settings.EveningStartTime;

    /// <summary>המשך המקסימלי המותר לתור שמתחיל בשעה זו (בוקר/ערב).</summary>
    public static int MaxDurationAt(TimeSpan timeOfDay, SystemSettings settings) =>
        IsEvening(timeOfDay, settings) ? settings.EveningMaxDuration : settings.MorningMaxDuration;

    /// <summary>
    /// המשמרות שלקוחות יכולות לקבוע בהן: בלי המשמרות הפרטיות.
    /// includePrivate = מנהלת, שקובעת תורים גם במשמרות פרטיות.
    /// </summary>
    public static List<WorkShift> BookableShifts(IEnumerable<WorkShift> shifts, bool includePrivate) =>
        includePrivate ? shifts.ToList() : shifts.Where(s => !s.IsPrivate).ToList();

    /// <summary>אין תורים בשישי ובשבת.</summary>
    public static bool IsWeekend(DateTime date) =>
        date.DayOfWeek is DayOfWeek.Friday or DayOfWeek.Saturday;

    /// <summary>
    /// האם הרישום לתאריך זה כבר נסגר.
    /// תאריך T נסגר להזמנה ביום שלפניו בשעה LateBookingCutoffHour.
    /// </summary>
    public static bool IsBookingClosed(DateTime date, DateTime now, SystemSettings settings) =>
        now >= date.Date.AddDays(-1).AddHours(settings.LateBookingCutoffHour);

    /// <summary>האם המשך חוקי לבחירה (5–120 בקפיצות של 5).</summary>
    public static bool IsValidDuration(int durationMinutes) =>
        durationMinutes >= MinDuration && durationMinutes <= MaxDuration && durationMinutes % DurationStep == 0;

    /// <summary>
    /// בודק שתור נכנס בתוך אחד החלונות הפנויים ולא משאיר חור קטן מדי לפניו או אחריו.
    /// freeBlocks = החלונות הפנויים הגולמיים של היום (בלי חיתוך לפי "עכשיו").
    /// </summary>
    public static Result CheckSlotFit(IEnumerable<TimeBlock> freeBlocks, DateTime start, int durationMinutes, SystemSettings settings)
    {
        var endWithBuffer = start.AddMinutes(durationMinutes + settings.BufferTime); // סוף התור כולל באפר

        // חיפוש חלון שמכיל את התור לחלוטין
        var block = freeBlocks.FirstOrDefault(b => start >= b.Start && endWithBuffer <= b.End);
        if (block == null)
            return Result.Failure(AppointmentErrors.NoSlotFound);

        // חור > 0 וקטן מ-MinGapSize = חור שאי אפשר לנצל
        double gapBefore = (start - block.Start).TotalMinutes;
        double gapAfter = (block.End - endWithBuffer).TotalMinutes;
        if ((gapBefore > 0 && gapBefore < settings.MinGapSize) ||
            (gapAfter > 0 && gapAfter < settings.MinGapSize))
            return Result.Failure(AppointmentErrors.SmallGap);

        return Result.Success();
    }
}
