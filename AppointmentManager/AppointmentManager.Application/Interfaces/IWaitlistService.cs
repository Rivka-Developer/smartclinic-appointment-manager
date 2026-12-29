// =====================================
// קובץ: IWaitlistService.cs
// שכבה: Application → Interfaces
// תפקיד: חוזה לשירות רשימת ההמתנה: הרשמה, צפייה וביטול של הלקוחה,
//         ובדיקת יום שהתפנה בו מקום ושליחת מיילים לממתינות המתאימות.
// =====================================

using AppointmentManager.Application.DTOs;
using AppointmentManager.Domain.Common;

namespace AppointmentManager.Application.Interfaces;

public interface IWaitlistService
{
    /// <summary>הרשמה ליום ולחלק יום. עד WaitlistErrors.MaxActiveDays ימים שונים בבת אחת.</summary>
    Task<Result<WaitlistEntryResponse>> JoinAsync(Guid clientId, JoinWaitlistRequest request);

    /// <summary>הרישומים של הלקוחה מהיום והלאה.</summary>
    Task<Result<List<WaitlistEntryResponse>>> GetMineAsync(Guid clientId);

    /// <summary>הסרת רישום של הלקוחה עצמה.</summary>
    Task<Result> LeaveAsync(Guid clientId, Guid entryId);

    /// <summary>
    /// בודק את היום ושולח מייל לכל ממתינה שיש לה עכשיו שעה פנויה חדשה שמתאימה למשך ולחלק היום שלה.
    /// רץ ברקע מיד אחרי ביטול תור, פתיחת משמרת או הארכת משמרת. מחזיר כמה מיילים נשלחו.
    /// </summary>
    Task<int> NotifyDayAsync(DateTime date);

    /// <summary>מנהלת: כל הרישומים בטווח (עד MaxRangeDays ימים), עם שם הלקוחה – ליומן.</summary>
    Task<Result<List<AdminWaitlistEntryResponse>>> GetAdminRangeAsync(DateTime from, DateTime to);
}

/// <summary>
/// מכניס בדיקת רשימת המתנה ליום מסוים לתור ברקע (Hangfire), מיד – בלי השהיה.
/// נקרא אחרי ביטול תור, הוספת משמרת או עדכון משמרת.
/// </summary>
public interface IWaitlistNotificationQueue
{
    void Enqueue(DateTime date);
}
