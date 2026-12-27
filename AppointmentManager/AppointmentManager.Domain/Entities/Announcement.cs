// =====================================
// קובץ: Announcement.cs
// שכבה: Domain → Entities
// תפקיד: הודעה כללית שהמנהלת מפרסמת לכל הלקוחות.
//         הודעה רגילה מוצגת רק באתר (בדף הבית של הלקוחה).
//         הודעה דחופה מוצגת באתר וגם נשלחת במייל לכל הלקוחות הרשומות.
//         השליחה רצה ברקע במנות; ההתקדמות נשמרת כאן (EmailCursor), כך שאם השרת
//         עלה מחדש באמצע, השליחה ממשיכה מאותה נקודה ולא שולחת פעמיים.
// =====================================

namespace AppointmentManager.Domain.Entities
{
    public class Announcement
    {
        public Guid Id { get; set; } = Guid.NewGuid();

        /// <summary>כותרת קצרה, למשל "סגור בחול המועד".</summary>
        public string Title { get; set; } = default!;

        /// <summary>תוכן ההודעה (טקסט רגיל, שבירות שורה נשמרות).</summary>
        public string Body { get; set; } = default!;

        /// <summary>דחופה = מודגשת באתר ונשלחת גם במייל לכל הלקוחות.</summary>
        public bool IsUrgent { get; set; }

        /// <summary>
        /// היום האחרון שבו ההודעה מוצגת (כולל), לפי שעון ישראל.
        /// null = מוצגת עד שהמנהלת מוחקת אותה.
        /// </summary>
        public DateOnly? ExpiresOn { get; set; }

        /// <summary>זמני ההודעה בשעון ישראל (IsraelClock), כמו שעות התורים.</summary>
        public DateTime CreatedAt { get; set; } = Common.IsraelClock.Now;
        public DateTime? UpdatedAt { get; set; }

        // ── שליחה במייל ─────────────────────────────────────────────────────

        public AnnouncementEmailStatus EmailStatus { get; set; } = AnnouncementEmailStatus.None;

        /// <summary>כמה לקוחות היו ברשימת התפוצה כשהשליחה התחילה.</summary>
        public int EmailRecipients { get; set; }
        public int EmailSentCount { get; set; }
        public int EmailFailedCount { get; set; }

        /// <summary>
        /// מזהה הלקוחה האחרונה שטופלה. השליחה עוברת על הלקוחות לפי סדר המזהה,
        /// וממשיכה מכאן אחרי הפעלה מחדש של השרת.
        /// </summary>
        public Guid? EmailCursor { get; set; }

        public DateTime? EmailStartedAt { get; set; }
        public DateTime? EmailCompletedAt { get; set; }

        /// <summary>האם ההודעה עדיין מוצגת ביום הנתון.</summary>
        public bool IsActiveOn(DateOnly today) => ExpiresOn == null || ExpiresOn.Value >= today;
    }
}
