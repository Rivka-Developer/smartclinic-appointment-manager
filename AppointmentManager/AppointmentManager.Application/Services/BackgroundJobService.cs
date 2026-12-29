// =====================================
// קובץ: BackgroundJobService.cs
// שכבה: Application → Services
// תפקיד: מימוש שירות משימות רקע אוטומטיות.
//         משימות אלה מופעלות על ידי Hangfire לפי לוח הזמנים שהוגדר ב-Program.cs.
//         IServiceScopeFactory נדרש כי Hangfire מריץ Jobs מחוץ ל-HTTP Request,
//         ולכן לא ניתן להשתמש ב-Scoped Services ישירות - צריך ליצור scope חדש.
// =====================================

using AppointmentManager.Domain.Common;
using AppointmentManager.Application.Helpers;
using AppointmentManager.Application.Interfaces;
using AppointmentManager.Domain.Interfaces;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using AppointmentManager.Domain;
using System.Text;

namespace AppointmentManager.Application.Services;

/// <summary>
/// מימוש שירות משימות הרקע.
/// IServiceScopeFactory = מפעל ל-DI Scopes חדשים (כי Hangfire רץ מחוץ לבקשת HTTP).
/// </summary>
public class BackgroundJobService(IServiceScopeFactory scopeFactory, ILogger<BackgroundJobService> logger) : IBackgroundJobService
{
    /// <summary>
    /// רוחב חלון התזכורת בשעות. כפול ממרווח ההרצה של הג'וב (כל 4 שעות, ראו Program.cs),
    /// כדי שגם אם הרצה אחת נופלת, התור ייתפס בהרצה הבאה.
    /// </summary>
    private const int ReminderWindowHours = 8;

    /// <summary>
    /// שולח תזכורות אימייל ללקוחות עם תורים קרובים.
    /// מופעלת כל 4 שעות על ידי Hangfire.
    /// התזכורת נשלחת רק אחרי שנסגרה האפשרות לבטל (CancellationDeadlineHours),
    /// כדי שהיא תזכיר להגיע – ולא תזמין ביטול של הרגע האחרון.
    /// </summary>
    public async Task SendAppointmentRemindersAsync()
    {
        // יצירת Scope חדש - נדרש כי Hangfire חי מחוץ לבקשת HTTP
        using var scope = scopeFactory.CreateScope();

        // שליפת שירותים מה-Scope החדש
        var uow = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
        var emailService = scope.ServiceProvider.GetRequiredService<IEmailService>();

        var settings = await uow.Settings.GetSettingsAsync();
        string businessName = settings?.BusinessName ?? "SmartClinic";
        int deadlineHours = settings?.CancellationDeadlineHours ?? 24;

        // חלון תזכורת: 8 שעות שמתחילות ברגע שנסגר הביטול.
        // עם 24 שעות: תורים שמתחילים בעוד 16 עד 24 שעות. כבר אי אפשר לבטל אותם
        // (הביטול נחסם כשנותרו פחות מ-deadlineHours), והג'וב רץ כל 4 שעות,
        // כך שכל תור נכנס לחלון לפחות פעם אחת ומקבל תזכורת 20–24 שעות לפניו
        // (ReminderSentAt מונע שליחה כפולה כשהוא נכנס לחלון פעמיים).
        var now = IsraelClock.Now;
        var windowEnd = now.AddHours(deadlineHours);
        var windowStart = now.AddHours(Math.Max(0, deadlineHours - ReminderWindowHours));

        var appointments = await uow.Appointments.GetActiveAppointmentsByTimeRangeAsync(windowStart, windowEnd);

        // מעבר על כל תור ושליחת תזכורת
        foreach (var app in appointments)
        {
            // שליחה רק ללקוחות עם אימייל תקין (לא ManagedClient)
            if (app.Client == null || string.IsNullOrEmpty(app.Client.Email) ||
                app.Client.Role == UserRole.ManagedClient)
                continue;

            // אידמפוטנטיות: אם כבר נשלחה תזכורת - דלג (מונע כפילות ב-retry של Hangfire)
            if (app.ReminderSentAt.HasValue) continue;

            try
            {
                var email = EmailTemplates.AppointmentReminder(app.Client.FullName, app.StartTime, businessName, app.Client.PreferredLanguage);

                await emailService.SendEmailAsync(app.Client.Email, email.Subject, email.Body);

                app.SetReminderSent(DateTime.UtcNow);
                await uow.Appointments.UpdateAsync(app);
                await uow.SaveChangesAsync();
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "שגיאה בשליחת תזכורת לתור {AppointmentId} ללקוח {Email}",
                    app.Id, app.Client.Email);
                // ממשיך ללקוח הבא - כשל אחד לא קורס את כל ה-Job
            }
        }
    }

    /// <summary>
    /// שולח דוח יומי למנהל/ת עם מספר התורים למחר.
    /// מופעלת כל יום ב-20:00 על ידי Hangfire.
    /// </summary>
    public async Task SendDailyAdminReportAsync()
    {
        // יצירת Scope חדש
        using var scope = scopeFactory.CreateScope();
        var uow = scope.ServiceProvider.GetRequiredService<IUnitOfWork>();
        var emailService = scope.ServiceProvider.GetRequiredService<IEmailService>();

        // שליפת הגדרות מערכת - להשגת האימייל של המנהל/ת
        var settings = await uow.Settings.GetSettingsAsync();
        if (settings == null || string.IsNullOrWhiteSpace(settings.AdminContactEmail)) return;

        var tomorrow = IsraelClock.Now.AddDays(1).Date;

        // שליפת כל התורים למחר (כולל פרטי לקוחות לספירה)
        var apps = await uow.Appointments.GetWithClientsByDateRangeAsync(tomorrow, tomorrow);
        var sortedApps = apps.OrderBy(a => a.StartTime).ToList();

        // שורת הממתינות: מי עוד מחכה למקום מחר (המנהלת יכולה להתקשר אליהן)
        var tomorrowUtc = DateTime.SpecifyKind(tomorrow, DateTimeKind.Utc);
        var waiting = (await uow.Waitlist.GetRangeWithClientsAsync(tomorrowUtc, tomorrowUtc))
            .Where(w => w.Client != null)
            .Select(w => new EmailTemplates.WaitlistReportRow(w.Client.FullName, w.Part == WaitlistDayPart.Evening, w.DurationMinutes))
            .ToList();

        if (sortedApps.Count == 0 && waiting.Count == 0) return;

        var reportRows = sortedApps
            .Select(a => new EmailTemplates.AppointmentReportRow(
                a.StartTime,
                a.EndTime,
                a.Client?.FullName)) // null → "לקוח לא ידוע" בשפת הדוח
            .ToList();

        // הדוח נשלח בשפה המועדפת של המנהלת
        var admin = await uow.Users.GetAdminAsync();
        var email = EmailTemplates.AdminDailyReport(tomorrow, reportRows, settings.BusinessName ?? "SmartClinic", admin?.PreferredLanguage, waiting);

        await emailService.SendEmailAsync(settings.AdminContactEmail, email.Subject, email.Body);
    }
}
//http://localhost:5225/hangfire-כאן אפשר לראות את לוח הבקרה של Hangfire עם כל המשימות המתוזמנות והסטטוס שלהן.
