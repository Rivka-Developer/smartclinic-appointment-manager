// =====================================
// קובץ: WaitlistEntry.cs
// שכבה: Domain → Entities
// תפקיד: רישום של לקוחה לרשימת ההמתנה ליום אחד ולחלק יום אחד (בוקר או ערב), עם משך.
//         כשמתפנה ביום הזה מקום שמתאים למשך שלה (ביטול, משמרת חדשה או הארכת משמרת),
//         נשלח לה מייל עם השעות הפנויות. הראשונה שקובעת מקבלת את התור:
//         אין שמירת תור, אין טוקן ואין ג'וב מתוזמן.
//
//         חיסכון במיילים:
//           - NotifiedTimes שומר את כל השעות שכבר נשלחו לה, ואותן שעות לא נשלחות פעמיים;
//           - עד MaxEmails מיילים לכל רישום.
// =====================================

namespace AppointmentManager.Domain.Entities
{
    public class WaitlistEntry
    {
        /// <summary>כמה מיילים לכל היותר נשלחים לרישום אחד.</summary>
        public const int MaxEmails = 3;

        public Guid Id { get; set; } = Guid.NewGuid();

        public Guid ClientId { get; set; }
        public User Client { get; set; } = null!;

        /// <summary>היום המבוקש (תאריך בלבד, Kind=Utc), כמו WorkShift.Date.</summary>
        public DateTime Date { get; set; }

        public WaitlistDayPart Part { get; set; }

        /// <summary>משך התור שהלקוחה צריכה, בדקות. חור קצר יותר לא מודיע לה.</summary>
        public int DurationMinutes { get; set; }

        /// <summary>זמן ההרשמה בשעון ישראל (IsraelClock).</summary>
        public DateTime CreatedAt { get; set; } = Common.IsraelClock.Now;

        // ── מיילים שנשלחו ───────────────────────────────────────────────────

        public int EmailsSent { get; set; }

        /// <summary>
        /// כל שעות ההתחלה שכבר נשלחו לה, בפורמט "HH:mm" ומופרדות בפסיק (למשל "10:30,11:00").
        /// מייל חדש נשלח רק אם יש שעה שאינה כאן.
        /// </summary>
        public string NotifiedTimes { get; set; } = string.Empty;

        public DateTime? LastNotifiedAt { get; set; }

        /// <summary>האם הרישום עוד בתוקף ביום הנתון (היום המבוקש לא עבר).</summary>
        public bool IsActiveOn(DateTime today) => Date.Date >= today.Date;
    }
}
