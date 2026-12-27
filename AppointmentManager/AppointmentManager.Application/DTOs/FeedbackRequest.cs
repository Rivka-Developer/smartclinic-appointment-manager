// =====================================
// קובץ: FeedbackRequest.cs
// שכבה: Application → DTOs
// תפקיד: פנייה מפס "האתר בהרצה" – תקלה, בעיה או הצעה לשיפור.
//         נשלחת במייל לכתובת התמיכה (Support:Email), ולא נשמרת בבסיס הנתונים.
// =====================================

namespace AppointmentManager.Application.DTOs;

public class FeedbackRequest
{
    /// <summary>סוג הפנייה: Bug / Problem / Suggestion.</summary>
    public string Type { get; set; } = string.Empty;

    /// <summary>תוכן הפנייה.</summary>
    public string Message { get; set; } = string.Empty;

    /// <summary>שם לחזרה – רק כשהפונה לא מחוברת (למחוברת לוקחים מהחשבון).</summary>
    public string? ContactName { get; set; }

    /// <summary>מייל לחזרה – אופציונלי, רק כשהפונה לא מחוברת.</summary>
    public string? ContactEmail { get; set; }

    /// <summary>העמוד שממנו נשלחה הפנייה – עוזר לאתר את הבעיה.</summary>
    public string? PageUrl { get; set; }

    /// <summary>שפת הממשק בזמן השליחה.</summary>
    public string? Language { get; set; }

    /// <summary>
    /// מלכודת לבוטים (honeypot): שדה מוסתר בטופס. אדם לא ממלא אותו,
    /// בוט שממלא כל שדה – כן. פנייה עם ערך כאן "מתקבלת" בשקט ולא נשלחת.
    /// </summary>
    public string? Website { get; set; }
}

/// <summary>פרטי הפונה המחוברת, מתוך ה-JWT. null = לא מחוברת.</summary>
public record FeedbackSender(string FullName, string Email, string Role);
