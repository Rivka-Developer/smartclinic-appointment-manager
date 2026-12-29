// =====================================
// קובץ: WaitlistCleanup.cs
// שכבה: Application → Helpers
// תפקיד: מחיקת הרישומים של לקוחה מרשימת ההמתנה ליום שבו היא קיבלה תור
//         (קבעה בעצמה, המנהלת קבעה לה, או שקיבלה תור מהחלפה).
//         נקרא אחרי שהתור כבר נשמר: כישלון כאן רק נרשם בלוג ולא מבטל את התור.
//         ממילא לא יישלח לה מייל על היום הזה, כי יש לה בו תור.
// =====================================

using AppointmentManager.Domain.Interfaces;
using Microsoft.Extensions.Logging;

namespace AppointmentManager.Application.Helpers;

public static class WaitlistCleanup
{
    public static async Task RemoveForBookedDayAsync(IUnitOfWork uow, Guid clientId, DateTime startTime, ILogger logger)
    {
        try
        {
            var day = DateTimeHelpers.AsUtc(startTime.Date);
            int removed = await uow.Waitlist.RemoveForClientDayAsync(clientId, day);
            if (removed > 0)
                logger.LogInformation("לקוחה {ClientId} קיבלה תור ב-{Date:dd/MM/yyyy}; {Count} רישומים הוסרו מרשימת ההמתנה",
                    clientId, day, removed);
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "הסרת הרישומים של לקוחה {ClientId} מרשימת ההמתנה נכשלה", clientId);
        }
    }
}
