// =====================================
// קובץ: CalendarLinks.cs
// שכבה: Application → Helpers
// תפקיד: בניית קישור "הוספה ליומן Google" לתור, לכפתור במייל האישור.
//         אותו קישור נבנה גם ב-Frontend (calendar-export.ts) – לשמור על אותו מבנה.
// =====================================

using System.Globalization;

namespace AppointmentManager.Application.Helpers;

/// <summary>
/// קישורים להוספת תור ליומן חיצוני.
/// </summary>
public static class CalendarLinks
{
    /// <summary>
    /// אזור הזמן של הקליניקה. זמני התורים נשמרים כשעון קיר בישראל,
    /// ולכן הקישור שולח את השעה כמו שהיא, יחד עם אזור הזמן (ctz), בלי המרה ל-UTC.
    /// </summary>
    public const string TimeZoneId = "Asia/Jerusalem";

    /// <summary>
    /// קישור שפותח את Google Calendar בדפדפן עם אירוע ממולא (כותרת, שעת התחלה וסיום).
    /// הלקוחה רק לוחצת "שמירה". לא צריך התחברות לאתר שלנו ולא פונים לשרת.
    /// </summary>
    /// <param name="title">כותרת האירוע ביומן</param>
    /// <param name="startTime">שעת התחלה (שעון קיר בישראל; ה-Kind לא משנה)</param>
    /// <param name="durationMinutes">משך התור בדקות</param>
    public static string GoogleCalendarUrl(string title, DateTime startTime, int durationMinutes)
    {
        var end = startTime.AddMinutes(durationMinutes);
        string dates = $"{Stamp(startTime)}/{Stamp(end)}";
        return "https://calendar.google.com/calendar/render?action=TEMPLATE"
             + $"&text={Uri.EscapeDataString(title)}"
             + $"&dates={dates}"
             + $"&ctz={Uri.EscapeDataString(TimeZoneId)}";
    }

    /// <summary>פורמט התאריך של Google: 20261227T103000 (בלי Z = לפי ctz).</summary>
    private static string Stamp(DateTime dt) => dt.ToString("yyyyMMdd'T'HHmmss", CultureInfo.InvariantCulture);
}
