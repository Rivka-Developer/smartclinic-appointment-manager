// =====================================
// קובץ: IsraelClock.cs
// שכבה: Domain → Common
// תפקיד: מקור אמת אחד ל"עכשיו" בכל השוואה מול שעת תור.
//         שעות התורים והמשמרות נשמרות לפי שעון ישראל, עם Kind=Utc (דרישה של Npgsql).
//         לכן אסור להשוות אותן ל-DateTime.UtcNow, וגם לא ל-DateTime.Now
//         (שתלוי בשעון השרת: ב-Render הוא UTC).
//         לחותמות זמן (CreatedAt, תוקף Token וכו') ממשיכים להשתמש ב-DateTime.UtcNow.
// =====================================

namespace AppointmentManager.Domain.Common;

public static class IsraelClock
{
    private static readonly TimeZoneInfo Zone = TimeZoneInfo.FindSystemTimeZoneById("Israel Standard Time");

    /// <summary>השעה הנוכחית בישראל, באותו פורמט שבו נשמרות שעות התורים.</summary>
    public static DateTime Now => FromUtc(DateTime.UtcNow);

    /// <summary>ממיר רגע ב-UTC לשעון ישראל (כולל שעון קיץ), ומסמן Kind=Utc כמו שעות התורים.</summary>
    public static DateTime FromUtc(DateTime utc) =>
        DateTime.SpecifyKind(
            TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(utc, DateTimeKind.Utc), Zone),
            DateTimeKind.Utc);
}
