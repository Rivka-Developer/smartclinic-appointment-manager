// =====================================
// קובץ: IFeedbackService.cs
// שכבה: Application → Interfaces
// תפקיד: שליחת פניות מפס "האתר בהרצה" למייל התמיכה.
// =====================================

using AppointmentManager.Application.DTOs;
using AppointmentManager.Domain.Common;

namespace AppointmentManager.Application.Interfaces;

public interface IFeedbackService
{
    /// <summary>
    /// בודק את הפנייה ושולח אותה במייל לכתובת התמיכה.
    /// </summary>
    /// <param name="request">תוכן הפנייה מהטופס</param>
    /// <param name="sender">פרטי המשתמשת המחוברת, או null לאורחת</param>
    /// <param name="userAgent">הדפדפן, מכותרת הבקשה</param>
    Task<Result> SendAsync(FeedbackRequest request, FeedbackSender? sender, string? userAgent);
}
