// =====================================
// קובץ: AppointmentService.cs
// שכבה: Application → Services
// תפקיד: מימוש שירות ניהול תורים - הלוגיקה העסקית המרכזית.
//         אחראי על: קביעת תורים, ביטולם, ושליפת מידע.
//         מטפל בעסקאות (Transactions) לבטיחות במקרה של בקשות מקביליות.
//         שולח אימיילים אישור/ביטול ללקוחות.
// =====================================

using AppointmentManager.Application.DTOs;
using AppointmentManager.Application.Helpers;
using AppointmentManager.Application.Interfaces;
using AppointmentManager.Domain;
using AppointmentManager.Domain.Common;
using AppointmentManager.Domain.Entities;
using AppointmentManager.Domain.Interfaces;
using AutoMapper;
using BC = BCrypt.Net.BCrypt; // לצורך יצירת סיסמה אקראית ל-ManagedClient
using Microsoft.Extensions.Logging;
using System.Data;

namespace AppointmentManager.Application.Services;

/// <summary>
/// מימוש שירות ניהול תורים.
/// Primary Constructor: כל הפרמטרים מוזרקים על ידי ה-DI Container.
/// </summary>
public class AppointmentService(
    IAvailabilityService availabilityService, // לבדיקת זמינות
    IMapper mapper,                           // להמרת DTOs לישויות
    IUnitOfWork uow,                          // לגישה לבסיס הנתונים
    IEmailService emailService,               // לשליחת אימיילים
    IWaitlistNotificationQueue waitlistQueue, // בדיקת רשימת ההמתנה אחרי ביטול
    ILogger<AppointmentService> logger)       // לרישום לוגים
    : IAppointmentService
{
    /// <summary>
    /// קובע תור במערכת לאחר אימות וסדרת בדיקות.
    /// מבצע פעולה זו בתוך עסקה (Transaction) כדי למנוע תורים כפולים.
    /// </summary>
    public async Task<Result> BookAppointmentAsync(Appointment app)
    {
        var validationResult = app.Validate();
        if (!validationResult.IsSuccess) return validationResult;

        // בדיקה: אין תורים בשישי ושבת
        if (BookingRules.IsWeekend(app.StartTime))
            return Result.Failure(AppointmentErrors.WeekendNotAllowed);

        // תאריך T חסום להזמנה אם עברנו את שעת הסגירה שלו: (T - יום) ב-LateBookingCutoffHour
        var settings = await uow.Settings.GetSettingsAsync();
        if (settings != null && BookingRules.IsBookingClosed(app.StartTime, IsraelClock.Now, settings))
            return Result.Failure(AppointmentErrors.LateNightCutoff(settings.LateBookingCutoffHour));

        await uow.BeginTransactionAsync(IsolationLevel.ReadCommitted);
        try
        {
            var coreResult = await ExecuteBookingCoreAsync(app, includePrivateShifts: false); // לקוחה: לא במשמרת פרטית
            if (!coreResult.IsSuccess) { await uow.RollbackAsync(); return coreResult; }

            await uow.CommitAsync();
            logger.LogInformation("תור נקבע בהצלחה - לקוח {ClientId} בשעה {StartTime} למשך {Duration} דקות",
                app.ClientId, app.StartTime, app.DurationMinutes);
        }
        catch (ConcurrencyConflictException)
        {
            await uow.RollbackAsync();
            logger.LogWarning("התנגשות במקביל בהזמנת תור - לקוח {ClientId} בשעה {StartTime}", app.ClientId, app.StartTime);
            return Result.Failure(AppointmentErrors.SlotTaken);
        }
        catch (UniqueConstraintViolationException)
        {
            // תור פעיל אחר באותה שעת התחלה נשמר במקביל (האינדקס הייחודי חסם)
            await uow.RollbackAsync();
            logger.LogWarning("תור כפול באותה שעה נחסם - לקוח {ClientId} בשעה {StartTime}", app.ClientId, app.StartTime);
            return Result.Failure(AppointmentErrors.SlotTaken);
        }
        catch (Exception ex)
        {
            await uow.RollbackAsync();
            logger.LogError(ex, "שגיאה בהזמנת תור - לקוח {ClientId} בשעה {StartTime}", app.ClientId, app.StartTime);
            throw;
        }

        // היא קיבלה תור ביום הזה: הרישומים שלה לרשימת ההמתנה של היום הזה כבר לא נחוצים
        await WaitlistCleanup.RemoveForBookedDayAsync(uow, app.ClientId, app.StartTime, logger);

        // שליחת אימייל אישור מחוץ לטרנזקציה – כישלון לא מבטל תור שנשמר
        await TrySendConfirmationEmailAsync(app, isCancellation: false);
        return Result.Success();
    }

    /// <summary>
    /// קביעת תור על ידי מנהל/ת עבור לקוח לפי שם + טלפון.
    /// יצירת הלקוח והזמנת התור עטופות בטרנזקציה אחת – אם הזמנה נכשלת, הלקוח לא נשמר.
    /// </summary>
    public async Task<Result> AdminBookForClientAsync(AppointmentRequest request)
    {
        // ה-Frontend שולח זמן מקומי בלי timezone (Kind=Unspecified), ו-Postgres דורש Kind=Utc
        request = request with { StartTime = DateTimeHelpers.AsUtc(request.StartTime) };

        // בדיקה: אין תורים בשישי ושבת
        if (BookingRules.IsWeekend(request.StartTime))
            return Result.Failure(AppointmentErrors.WeekendNotAllowed);

        await uow.BeginTransactionAsync(IsolationLevel.ReadCommitted);
        try
        {
            var client = await uow.Users.FindByPhoneAsync(request.ClientPhone);

            if (client == null)
            {
                client = new User
                {
                    FullName = request.ClientName,
                    PhoneNumber = request.ClientPhone,
                    Email = $"managed_{Guid.NewGuid():N}@internal.local",
                    PasswordHash = BC.HashPassword(Guid.NewGuid().ToString()),
                    Role = UserRole.ManagedClient
                };
                await uow.Users.AddAsync(client);
                await uow.SaveChangesAsync();
            }

            var app = new Appointment
            {
                ClientId = client.Id,
                StartTime = request.StartTime,
                DurationMinutes = request.DurationMinutes
            };

            var validationResult = app.Validate();
            if (!validationResult.IsSuccess) { await uow.RollbackAsync(); return validationResult; }

            var coreResult = await ExecuteBookingCoreAsync(app, includePrivateShifts: true); // מנהלת: גם משמרות פרטיות
            if (!coreResult.IsSuccess) { await uow.RollbackAsync(); return coreResult; }

            await uow.CommitAsync();
            logger.LogInformation("תור נקבע על ידי מנהל - לקוח {Phone} בשעה {StartTime}", request.ClientPhone, request.StartTime);

            // אחרי השמירה. לא זורק, ולכן לא מגיע ל-Rollback שלמטה
            await WaitlistCleanup.RemoveForBookedDayAsync(uow, client.Id, app.StartTime, logger);

            // מייל אישור ללקוחה רשומה (ל-ManagedClient אין מייל אמיתי והפונקציה מדלגת עליה). לא זורק
            await TrySendConfirmationEmailAsync(app, isCancellation: false);
            return Result.Success();
        }
        catch (ConcurrencyConflictException)
        {
            await uow.RollbackAsync();
            return Result.Failure(AppointmentErrors.SlotTaken);
        }
        catch (UniqueConstraintViolationException)
        {
            // לקוחה עם אותו טלפון (או תור באותה שעה) נוצרו במקביל - ניסיון חוזר ימצא את הלקוחה הקיימת
            await uow.RollbackAsync();
            return Result.Failure(Error.Conflict("User.PhoneExists", "לקוחה עם מספר הטלפון הזה או תור באותה שעה נוצרו זה עתה. נסי לקבוע שוב."));
        }
        catch (Exception ex)
        {
            await uow.RollbackAsync();
            logger.LogError(ex, "שגיאה בהזמנת תור על ידי מנהל - {Phone}", request.ClientPhone);
            throw;
        }
    }

    // ── פונקציות עזר פרטיות ──────────────────────────────────────────────────

    /// <summary>
    /// לוגיקת הזמנה ללא ניהול טרנזקציה – נקראת מתוך טרנזקציה פתוחה.
    /// includePrivateShifts = מנהלת: מותר לקבוע גם במשמרת פרטית.
    /// </summary>
    private async Task<Result> ExecuteBookingCoreAsync(Appointment app, bool includePrivateShifts)
    {
        // משך חוקי: לפחות 5 דקות ובכפולות של 5 (המקסימום נבדק מיד אחר כך לפי בוקר/ערב)
        if (app.DurationMinutes < BookingRules.MinDuration || app.DurationMinutes % BookingRules.DurationStep != 0)
            return Result.Failure(AppointmentErrors.InvalidDuration);

        var settings = await uow.Settings.GetSettingsAsync();
        if (settings == null)
            return Result.Failure(AppointmentErrors.NotFound);

        // נעילת היום עד סוף העסקה: הזמנה מקבילה לאותו יום תחכה כאן, ותראה את התור הזה בבדיקת הזמינות.
        // בלי הנעילה שתי הזמנות חופפות (10:00 ו-10:15) היו עוברות את הבדיקה במקביל ונשמרות שתיהן.
        await uow.LockBookingDayAsync(app.StartTime.Date);

        int maxAllowed = BookingRules.MaxDurationAt(app.StartTime.TimeOfDay, settings);

        if (app.DurationMinutes > maxAllowed)
        {
            logger.LogWarning("הזמנת תור נדחתה - משך {Duration} עולה על מקסימום {Max} ללקוח {ClientId}",
                app.DurationMinutes, maxAllowed, app.ClientId);
            return Result.Failure(AppointmentErrors.TooLong(maxAllowed));
        }

        var availabilityCheck = await availabilityService.IsSlotAvailableAsync(app.StartTime, app.DurationMinutes, includePrivateShifts);
        if (!availabilityCheck.IsSuccess)
        {
            logger.LogWarning("הזמנת תור נדחתה - חריץ לא זמין בשעה {StartTime} ללקוח {ClientId}",
                app.StartTime, app.ClientId);
            return availabilityCheck;
        }

        await uow.Appointments.AddAsync(app);
        await uow.SaveChangesAsync();
        return Result.Success();
    }

    /// <summary>
    /// שליחת אימייל אישור/ביטול בשפה המועדפת של הלקוחה – כישלון נרשם בלבד, לא מעלה חריגה.
    /// </summary>
    private async Task TrySendConfirmationEmailAsync(Appointment app, bool isCancellation)
    {
        try
        {
            var client = await uow.Users.GetByIdAsync(app.ClientId);
            if (client == null || client.Role == UserRole.ManagedClient || string.IsNullOrEmpty(client.Email))
                return;

            var settings = await uow.Settings.GetSettingsAsync();
            string businessName = settings?.BusinessName ?? "SmartClinic";
            int deadlineHours = settings?.CancellationDeadlineHours ?? 24;

            var email = isCancellation
                ? EmailTemplates.BookingCancellation(client.FullName, app.StartTime, businessName, client.PreferredLanguage)
                : EmailTemplates.BookingConfirmation(client.FullName, app.StartTime, app.DurationMinutes, deadlineHours, businessName, client.PreferredLanguage);

            await emailService.SendEmailAsync(client.Email, email.Subject, email.Body);
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "שגיאה בשליחת אימייל {Kind} - לקוח {ClientId}", isCancellation ? "ביטול" : "אישור", app.ClientId);
        }
    }

    /// <summary>
    /// מחזיר בלוקי זמן תפוסים מאוחדים לתצוגת לקוח.
    /// </summary>
    public async Task<Result<List<TimeBlock>>> GetClientViewAsync(DateTime date)
    {
        var apps = await uow.Appointments.GetActiveAppointmentsByDateAsync(date);
        var settings = await uow.Settings.GetSettingsAsync();

        // חישוב בלוקים תפוסים מאוחדים (תורים חופפים מחוברים לגוש אחד)
        var busyBlocks = availabilityService.CalculateMergedBusyBlocks(apps, settings);
        return Result.Success(busyBlocks);
    }

    /// <summary>
    /// מחזיר את כל התורים בטווח תאריכים לצפייה ביומן המנהל/ת.
    /// </summary>
    public async Task<Result<List<AppointmentResponse>>> GetAdminCalendarAsync(DateTime start, DateTime end)
    {
        // שליפה כולל פרטי לקוחות (Include Client)
        var apps = await uow.Appointments.GetWithClientsByDateRangeAsync(start, end);

        // המרה ל-DTOs (AutoMapper)
        var response = mapper.Map<List<AppointmentResponse>>(apps);
        return Result.Success(response);
    }

    /// <summary>
    /// מבטל תור קיים.
    /// לקוח: מוגבל לתור שלו + חלון ביטול.
    /// מנהל: ללא הגבלות.
    /// </summary>
    public async Task<Result> CancelAppointmentAsync(Guid appointmentId, Guid userId, UserRole userRole, bool notifyWaitlist = true)
    {
        // חיפוש התור
        var app = await uow.Appointments.GetByIdAsync(appointmentId);
        if (app == null) return Result.Failure(AppointmentErrors.NotFound); // לא נמצא

        // בדיקת הרשאה: לקוח יכול לבטל רק את התור שלו
        if (userRole == UserRole.Client && app.ClientId != userId)
            return Result.Failure(AuthErrors.Unauthorized);

        // בדיקת מדיניות ביטול ללקוחות
        if (userRole == UserRole.Client)
        {
            var settings = await uow.Settings.GetSettingsAsync();
            if (settings == null)
                return Result.Failure(AppointmentErrors.NotFound);

            var hoursUntilAppointment = (app.StartTime - IsraelClock.Now).TotalHours;
            if (hoursUntilAppointment < settings.CancellationDeadlineHours)
                return Result.Failure(AppointmentErrors.CannotCancel(settings.CancellationDeadlineHours));
        }

        if (app.Status == AppointmentStatus.Cancelled)
            return Result.Success(); // כבר בוטל - אין מה לעשות ולא שולחים שוב אימייל ביטול

        // ביצוע הביטול (Soft Delete - שינוי סטטוס)
        app.Status = AppointmentStatus.Cancelled;
        await uow.Appointments.UpdateAsync(app);

        // תור שבוטל יורד גם מלוח ההחלפות - אחרת לקוחה אחרת יכולה "לקבל" תור שכבר לא קיים
        var activeOffer = await uow.SwapOffers.GetActiveOfferByAppointmentIdAsync(appointmentId);
        if (activeOffer != null)
        {
            activeOffer.Status = SwapOfferStatus.Cancelled;
            await uow.SwapOffers.UpdateAsync(activeOffer);
        }

        await uow.SaveChangesAsync(); // שמירה אחת: התור וההצעה מתבטלים יחד

        logger.LogInformation("תור בוטל - מזהה תור {AppointmentId} על ידי {UserId} (תפקיד: {Role})",
            appointmentId, userId, userRole);

        await TrySendConfirmationEmailAsync(app, isCancellation: true);

        // התפנה מקום: הממתינות ליום הזה מקבלות מייל מיד (ברקע). רק המנהלת יכולה לוותר על זה.
        if (userRole != UserRole.Admin || notifyWaitlist)
            waitlistQueue.Enqueue(app.StartTime.Date);

        return Result.Success();
    }

    /// <summary>
    /// מחזיר את היסטוריית התורים של משתמש ספציפי.
    /// </summary>
    public async Task<Result<List<AppointmentResponse>>> GetUserHistoryAsync(Guid userId)
    {
        // שליפת כל התורים של המשתמש (עבר, עתיד, מבוטלים)
        var appointments = await uow.Appointments.GetByClientIdAsync(userId);

        // המרה ל-DTOs
        var response = mapper.Map<List<AppointmentResponse>>(appointments);
        return Result.Success(response);
    }
}
