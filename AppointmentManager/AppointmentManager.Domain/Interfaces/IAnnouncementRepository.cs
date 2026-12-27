// =====================================
// קובץ: IAnnouncementRepository.cs
// שכבה: Domain → Interfaces
// תפקיד: חוזה לגישה לנתוני ההודעות הכלליות.
// =====================================

using AppointmentManager.Domain.Entities;

namespace AppointmentManager.Domain.Interfaces
{
    public interface IAnnouncementRepository
    {
        /// <summary>כל ההודעות, מהחדשה לישנה (למסך הניהול).</summary>
        Task<List<Announcement>> GetAllAsync();

        /// <summary>הודעות שמוצגות ביום הנתון, דחופות קודם ואז מהחדשה לישנה.</summary>
        Task<List<Announcement>> GetActiveAsync(DateOnly today);

        /// <summary>הודעה לפי מזהה, במעקב שינויים (לעדכון).</summary>
        Task<Announcement?> GetByIdAsync(Guid id);

        /// <summary>מזהי ההודעות שהשליחה שלהן במייל לא הסתיימה (לחידוש אחרי הפעלת השרת).</summary>
        Task<List<Guid>> GetSendingIdsAsync();

        Task AddAsync(Announcement announcement);
        void Remove(Announcement announcement);
    }
}
