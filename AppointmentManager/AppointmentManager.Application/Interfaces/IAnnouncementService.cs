// =====================================
// קובץ: IAnnouncementService.cs
// שכבה: Application → Interfaces
// תפקיד: חוזה לשירות ההודעות הכלליות – ניהול, הצגה ושליחה במייל.
// =====================================

using AppointmentManager.Application.DTOs;
using AppointmentManager.Domain.Common;

namespace AppointmentManager.Application.Interfaces
{
    public interface IAnnouncementService
    {
        /// <summary>ההודעות שמוצגות היום באתר (מהמטמון כשאפשר, בלי להעיר את בסיס הנתונים).</summary>
        Task<Result<List<AnnouncementResponse>>> GetActiveAsync();

        /// <summary>כל ההודעות למסך הניהול, כולל מצב השליחה.</summary>
        Task<Result<AdminAnnouncementsResponse>> GetAllAdminAsync();

        /// <summary>יוצר הודעה. אם היא דחופה – מתחיל שליחה במייל ברקע.</summary>
        Task<Result<AdminAnnouncementResponse>> CreateAsync(CreateAnnouncementRequest request);

        Task<Result<AdminAnnouncementResponse>> UpdateAsync(Guid id, UpdateAnnouncementRequest request);

        Task<Result> DeleteAsync(Guid id);

        /// <summary>הופך הודעה רגילה לדחופה ושולח אותה במייל לכל הלקוחות.</summary>
        Task<Result<AdminAnnouncementResponse>> SendEmailAsync(Guid id);

        /// <summary>
        /// משימת הרקע: שולחת את ההודעה במייל במנות, וממשיכה מהנקודה שנשמרה.
        /// לא זורקת חריגות – כשל במייל אחד נספר ולא עוצר את השאר.
        /// </summary>
        Task DeliverEmailsAsync(Guid id);

        /// <summary>בעליית השרת: מחדש שליחות שנקטעו באמצע.</summary>
        Task ResumePendingEmailsAsync();
    }

    /// <summary>
    /// מכניס משימת שליחה לתור הרקע (Hangfire). ממשק נפרד כדי ששכבת Application
    /// לא תהיה תלויה ב-Hangfire, וכדי שבבדיקות אפשר יהיה לבדוק שהשליחה הוזמנה.
    /// </summary>
    public interface IAnnouncementEmailQueue
    {
        void Enqueue(Guid announcementId);
    }
}
