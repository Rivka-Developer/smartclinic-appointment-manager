// =====================================
// קובץ: IWaitlistRepository.cs
// שכבה: Domain → Interfaces
// תפקיד: חוזה לגישה לנתוני רשימת ההמתנה.
// =====================================

using AppointmentManager.Domain.Entities;

namespace AppointmentManager.Domain.Interfaces
{
    public interface IWaitlistRepository
    {
        /// <summary>הרישומים של לקוחה מהיום והלאה, לפי תאריך ואז בוקר לפני ערב.</summary>
        Task<List<WaitlistEntry>> GetActiveByClientAsync(Guid clientId, DateTime today);

        /// <summary>כל הרישומים ליום אחד, עם הלקוחה, בלי מעקב (המונים מתעדכנים ב-RecordNotificationAsync).</summary>
        Task<List<WaitlistEntry>> GetForDayWithClientsAsync(DateTime date);

        /// <summary>כל הרישומים בטווח ימים (כולל הקצוות), עם הלקוחה, בלי מעקב – ליומן המנהלת ולדוח היומי.</summary>
        Task<List<WaitlistEntry>> GetRangeWithClientsAsync(DateTime from, DateTime to);

        /// <summary>רישום לפי מזהה, במעקב שינויים.</summary>
        Task<WaitlistEntry?> GetByIdAsync(Guid id);

        /// <summary>
        /// רושם מייל שנשלח: השעות שנשלחו, EmailsSent+1 ו-LastNotifiedAt, בעדכון ישיר אחד בבסיס הנתונים.
        /// מיד אחרי כל מייל, כדי שקריסה או רישום שנמחק בינתיים לא יבטלו את המונים של האחרות.
        /// </summary>
        /// <returns>false אם הרישום כבר לא קיים (הלקוחה הסירה את עצמה).</returns>
        Task<bool> RecordNotificationAsync(Guid id, string notifiedTimes, DateTime notifiedAt);

        /// <summary>
        /// מוחק את כל הרישומים של לקוחה ליום אחד (בוקר וערב), במחיקה ישירה אחת בבסיס הנתונים.
        /// נקרא אחרי שהיא קיבלה תור באותו יום: הבקשה שלה התמלאה.
        /// </summary>
        /// <returns>כמה רישומים נמחקו.</returns>
        Task<int> RemoveForClientDayAsync(Guid clientId, DateTime date);

        Task AddAsync(WaitlistEntry entry);
        void Remove(WaitlistEntry entry);
    }
}
