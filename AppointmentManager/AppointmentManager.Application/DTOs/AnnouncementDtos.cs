// =====================================
// קובץ: AnnouncementDtos.cs
// שכבה: Application → DTOs
// תפקיד: בקשות ותשובות של ההודעות הכלליות.
//         ללקוחה חוזרים רק השדות להצגה; למנהלת – גם מצב השליחה במייל.
// =====================================

namespace AppointmentManager.Application.DTOs;

/// <summary>יצירת הודעה חדשה (מנהלת).</summary>
public class CreateAnnouncementRequest
{
    public string Title { get; set; } = string.Empty;
    public string Body { get; set; } = string.Empty;

    /// <summary>דחופה = גם נשלחת במייל לכל הלקוחות הרשומות.</summary>
    public bool IsUrgent { get; set; }

    /// <summary>היום האחרון להצגה (כולל). null = עד שתימחק.</summary>
    public DateOnly? ExpiresOn { get; set; }
}

/// <summary>
/// עריכת הודעה קיימת. הדחיפות לא משתנה כאן: הפיכת הודעה רגילה לדחופה
/// נעשית בפעולה נפרדת (שליחה במייל), כדי שמייל לא יישלח בטעות מעריכה.
/// </summary>
public class UpdateAnnouncementRequest
{
    public string Title { get; set; } = string.Empty;
    public string Body { get; set; } = string.Empty;
    public DateOnly? ExpiresOn { get; set; }
}

/// <summary>הודעה להצגה באתר.</summary>
public record AnnouncementResponse(
    Guid Id,
    string Title,
    string Body,
    bool IsUrgent,
    DateTime CreatedAt,
    DateOnly? ExpiresOn);

/// <summary>הודעה במסך הניהול, כולל מצב השליחה במייל.</summary>
public record AdminAnnouncementResponse(
    Guid Id,
    string Title,
    string Body,
    bool IsUrgent,
    DateTime CreatedAt,
    DateTime? UpdatedAt,
    DateOnly? ExpiresOn,
    bool IsActive,
    string EmailStatus,
    int EmailRecipients,
    int EmailSentCount,
    int EmailFailedCount,
    DateTime? EmailCompletedAt);

/// <summary>מסך הניהול: כל ההודעות + כמה לקוחות יקבלו מייל אם תישלח הודעה דחופה.</summary>
public record AdminAnnouncementsResponse(
    List<AdminAnnouncementResponse> Items,
    int EmailRecipientCount);
