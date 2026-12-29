// =====================================
// קובץ: WaitlistErrors.cs
// שכבה: Domain → Common
// תפקיד: שגיאות מוגדרות מראש עבור רשימת ההמתנה.
// =====================================

namespace AppointmentManager.Domain.Common
{
    public static class WaitlistErrors
    {
        /// <summary>כמה ימים שונים לקוחה יכולה להמתין להם בבת אחת.</summary>
        public const int MaxActiveDays = 5;

        public static Error NotFound =>
            Error.NotFound("Waitlist.NotFound", "הרישום לרשימת ההמתנה לא נמצא.");

        public static Error NotYours =>
            Error.Unauthorized("Waitlist.NotYours", "הרישום הזה אינו שלך.");

        public static Error ClientNotFound =>
            Error.NotFound("Waitlist.ClientNotFound", "הלקוחה לא נמצאה.");

        public static Error OnlyClients =>
            Error.Validation("Waitlist.OnlyClients", "רק לקוחה רשומה עם מייל יכולה להירשם לרשימת ההמתנה.");

        public static Error PastDay =>
            Error.Validation("Waitlist.PastDay", "היום הזה כבר עבר.");

        public static Error Weekend =>
            Error.Validation("Waitlist.Weekend", "אין תורים בשישי ובשבת.");

        public static Error BookingClosed =>
            Error.Validation("Waitlist.BookingClosed", "הרישום לתורים ביום הזה כבר נסגר.");

        public static Error DurationTooLongForPart(int max) =>
            Error.Validation("Waitlist.DurationTooLongForPart", $"המשך ארוך מהמותר בחלק היום הזה (עד {max} דקות).",
                new Dictionary<string, object> { ["max"] = max });

        public static Error HasAppointment =>
            Error.Conflict("Waitlist.HasAppointment", "כבר יש לך תור ביום הזה.");

        public static Error AlreadyJoined =>
            Error.Conflict("Waitlist.AlreadyJoined", "כבר נרשמת לרשימת ההמתנה ליום הזה ולחלק היום הזה.");

        public static Error TooManyDays =>
            Error.Validation("Waitlist.TooManyDays", $"אפשר להמתין לעד {MaxActiveDays} ימים בבת אחת.",
                new Dictionary<string, object> { ["max"] = MaxActiveDays });
    }
}
