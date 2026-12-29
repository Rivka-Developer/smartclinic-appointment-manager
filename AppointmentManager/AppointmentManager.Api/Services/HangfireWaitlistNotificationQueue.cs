// =====================================
// קובץ: HangfireWaitlistNotificationQueue.cs
// שכבה: API → Services
// תפקיד: מכניס את בדיקת רשימת ההמתנה של יום לתור של Hangfire, לביצוע מיד.
//         Hangfire יוצר Scope חדש לכל משימה, ולכן IWaitlistService מקבל DbContext משלו.
//         אין השהיה ואין ג'וב מתוזמן: אם השרת נפל לפני שהמשימה רצה, הבדיקה תרוץ
//         בפעם הבאה שיתפנה מקום באותו יום.
// =====================================

using AppointmentManager.Application.Interfaces;
using Hangfire;

namespace AppointmentManager.Api.Services
{
    public class HangfireWaitlistNotificationQueue(IBackgroundJobClient jobs) : IWaitlistNotificationQueue
    {
        public void Enqueue(DateTime date)
        {
            var day = DateTime.SpecifyKind(date.Date, DateTimeKind.Utc);
            jobs.Enqueue<IWaitlistService>(s => s.NotifyDayAsync(day));
        }
    }
}
