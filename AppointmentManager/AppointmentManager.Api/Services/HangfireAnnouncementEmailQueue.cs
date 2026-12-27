// =====================================
// קובץ: HangfireAnnouncementEmailQueue.cs
// שכבה: API → Services
// תפקיד: מכניס את שליחת ההודעה הכללית במייל לתור של Hangfire.
//         Hangfire יוצר Scope חדש לכל משימה, ולכן IAnnouncementService מקבל
//         DbContext משלו ולא את זה של בקשת ה-HTTP (שכבר תיסגר).
//         האחסון של Hangfire בזיכרון (ראה Program.cs) – משימה שנקטעה בהפעלה מחדש
//         מתחדשת בעליית השרת דרך ResumePendingEmailsAsync.
// =====================================

using AppointmentManager.Application.Interfaces;
using Hangfire;

namespace AppointmentManager.Api.Services
{
    public class HangfireAnnouncementEmailQueue(IBackgroundJobClient jobs) : IAnnouncementEmailQueue
    {
        public void Enqueue(Guid announcementId) =>
            jobs.Enqueue<IAnnouncementService>(s => s.DeliverEmailsAsync(announcementId));
    }
}
