// =====================================
// קובץ: AnnouncementErrors.cs
// שכבה: Domain → Common
// תפקיד: שגיאות מוגדרות מראש עבור ההודעות הכלליות.
// =====================================

namespace AppointmentManager.Domain.Common
{
    public static class AnnouncementErrors
    {
        public const int TitleMaxLength = 120;
        public const int BodyMaxLength = 2000;

        public static Error NotFound =>
            Error.NotFound("Announcement.NotFound", "ההודעה לא נמצאה.");

        public static Error TitleRequired =>
            Error.Validation("Announcement.TitleRequired", "יש לכתוב כותרת להודעה.");

        public static Error TitleTooLong =>
            Error.Validation("Announcement.TitleTooLong", $"הכותרת ארוכה מדי (עד {TitleMaxLength} תווים).",
                new Dictionary<string, object> { ["max"] = TitleMaxLength });

        public static Error BodyRequired =>
            Error.Validation("Announcement.BodyRequired", "יש לכתוב את תוכן ההודעה.");

        public static Error BodyTooLong =>
            Error.Validation("Announcement.BodyTooLong", $"ההודעה ארוכה מדי (עד {BodyMaxLength} תווים).",
                new Dictionary<string, object> { ["max"] = BodyMaxLength });

        public static Error ExpiryInPast =>
            Error.Validation("Announcement.ExpiryInPast", "תאריך הסיום כבר עבר.");

        public static Error AlreadyEmailed =>
            Error.Conflict("Announcement.AlreadyEmailed", "ההודעה כבר נשלחה במייל.");

        public static Error Expired =>
            Error.Validation("Announcement.Expired", "אי אפשר לשלוח במייל הודעה שכבר לא מוצגת באתר.");    }
}
