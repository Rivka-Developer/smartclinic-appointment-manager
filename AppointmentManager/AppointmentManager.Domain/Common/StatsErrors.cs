// =====================================
// קובץ: StatsErrors.cs
// שכבה: Domain → Common
// תפקיד: שגיאות מוגדרות מראש עבור מסך הסטטיסטיקות של המנהלת.
// =====================================

namespace AppointmentManager.Domain.Common
{
    public static class StatsErrors
    {
        /// <summary>הטווח הארוך ביותר שאפשר לבקש בבת אחת (שנה ויום, בשביל שנה מעוברת).</summary>
        public const int MaxRangeDays = 366;

        public static Error InvalidRange =>
            Error.Validation("Stats.InvalidRange", $"טווח התאריכים לא תקין (עד {MaxRangeDays} ימים, ותאריך ההתחלה לפני הסיום).",
                new Dictionary<string, object> { ["max"] = MaxRangeDays });
    }
}
