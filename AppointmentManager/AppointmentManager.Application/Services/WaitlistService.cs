// =====================================
// קובץ: WaitlistService.cs
// שכבה: Application → Services
// תפקיד: רשימת ההמתנה.
//         לקוחה נרשמת ליום ולחלק יום (בוקר או ערב) עם המשך שהיא צריכה, עד 5 ימים שונים.
//         אפשר להירשם גם ליום שאין בו משמרות: מבחינת הלקוחה אין הבדל בין "תפוס" ל"אין משמרת".
//
//         כשמתפנה מקום ביום (ביטול תור, פתיחת משמרת או הארכת משמרת), NotifyDayAsync רץ ברקע
//         מיד ושולח מייל לכל ממתינה שיש לה עכשיו שעה פנויה שמתאימה לה. הראשונה שקובעת
//         מקבלת את התור: אין שמירת תור, אין טוקן ואין ג'וב מתוזמן.
//
//         ההתאמה מחושבת עם BuildDayStartTimes – אותו חישוב של הלוח ושל בדיקת ההזמנה – לפי
//         המשך של כל ממתינה, כך שחור של 5 דקות לא מודיע לממתינה לתור של 30.
//
//         חיסכון במיילים: מייל נשלח רק אם יש שעה שהתור בה לא נכלל בזמן שכבר נשלח לה
//         (כך שמקום שרק הצטמצם לא נשלח שוב), ועד WaitlistEntry.MaxEmails מיילים לרישום.
//
//         ממתינה שיש לה תור באותו יום (בכל חלק יום) לא נרשמת ולא מקבלת מייל
//         (כנראה קבעה מהמייל).
//
//         הבדיקות רצות אחת אחרי השנייה (NotifyLock): כמה משימות לאותו יום (למשל החלת תבנית
//         שבועית עם משמרת בוקר וערב) היו קוראות את אותם מונים ושולחות את אותן שעות פעמיים.
// =====================================

using System.Globalization;
using AppointmentManager.Application.DTOs;
using AppointmentManager.Application.Helpers;
using AppointmentManager.Application.Interfaces;
using AppointmentManager.Domain;
using AppointmentManager.Domain.Common;
using AppointmentManager.Domain.Entities;
using AppointmentManager.Domain.Interfaces;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace AppointmentManager.Application.Services;

public class WaitlistService(
    IUnitOfWork uow,
    IAvailabilityService availability,
    IEmailService emailService,
    IConfiguration config,
    ILogger<WaitlistService> logger) : IWaitlistService
{
    /// <summary>אותו קוד ואותם ערכים כמו בשירות הזמינות, כדי שהלקוח יתרגם את ההודעה באותה דרך.</summary>
    private static readonly Error InvalidDuration = Error.Validation(
        "Duration.Invalid",
        $"משך התור חייב להיות בין {BookingRules.MinDuration} ל-{BookingRules.MaxDuration} דקות, בקפיצות של {BookingRules.DurationStep}.",
        new Dictionary<string, object> { ["min"] = BookingRules.MinDuration, ["max"] = BookingRules.MaxDuration, ["step"] = BookingRules.DurationStep });

    private static readonly Error SettingsNotFound = Error.NotFound("Settings.NotFound", "הגדרות מערכת לא נמצאו");

    /// <summary>
    /// בדיקה אחת בכל רגע. מספיק נעילה בזיכרון: יש מופע שרת אחד, ו-Hangfire בזיכרון שלו.
    /// כל משימה קוראת את המונים בתוך הנעילה, אחרי שהקודמת כבר שמרה אותם.
    /// </summary>
    private static readonly SemaphoreSlim NotifyLock = new(1, 1);

    // ── הלקוחה ──────────────────────────────────────────────────────────────

    public async Task<Result<WaitlistEntryResponse>> JoinAsync(Guid clientId, JoinWaitlistRequest request)
    {
        var client = await uow.Users.GetByIdAsync(clientId);
        if (client == null) return Result.Failure<WaitlistEntryResponse>(WaitlistErrors.ClientNotFound);
        if (client.Role != UserRole.Client || string.IsNullOrWhiteSpace(client.Email))
            return Result.Failure<WaitlistEntryResponse>(WaitlistErrors.OnlyClients);

        if (!BookingRules.IsValidDuration(request.DurationMinutes))
            return Result.Failure<WaitlistEntryResponse>(InvalidDuration);

        var now = IsraelClock.Now;
        var date = DateTimeHelpers.AsUtc(request.Date.Date);
        if (date < now.Date) return Result.Failure<WaitlistEntryResponse>(WaitlistErrors.PastDay);
        if (BookingRules.IsWeekend(date)) return Result.Failure<WaitlistEntryResponse>(WaitlistErrors.Weekend);

        var settings = await uow.Settings.GetSettingsAsync();
        if (settings == null) return Result.Failure<WaitlistEntryResponse>(SettingsNotFound);

        // אם הלקוחות כבר לא יכולות לקבוע ליום הזה, גם מייל על מקום שהתפנה לא יעזור לה
        if (BookingRules.IsBookingClosed(date, now, settings))
            return Result.Failure<WaitlistEntryResponse>(WaitlistErrors.BookingClosed);

        int maxForPart = request.Part == WaitlistDayPart.Evening ? settings.EveningMaxDuration : settings.MorningMaxDuration;
        if (request.DurationMinutes > maxForPart)
            return Result.Failure<WaitlistEntryResponse>(WaitlistErrors.DurationTooLongForPart(maxForPart));

        // יש לה כבר תור ביום הזה: מייל לא יישלח לה, אז גם אין טעם להירשם
        var dayApps = await uow.Appointments.GetActiveAppointmentsByDateAsync(date);
        if (dayApps.Any(a => a.ClientId == clientId))
            return Result.Failure<WaitlistEntryResponse>(WaitlistErrors.HasAppointment);

        var active = await uow.Waitlist.GetActiveByClientAsync(clientId, now.Date);
        if (active.Any(e => e.Date.Date == date.Date && e.Part == request.Part))
            return Result.Failure<WaitlistEntryResponse>(WaitlistErrors.AlreadyJoined);

        // המגבלה היא על ימים שונים: בוקר וערב באותו יום נחשבים יום אחד
        bool isNewDay = !active.Any(e => e.Date.Date == date.Date);
        if (isNewDay && active.Select(e => e.Date.Date).Distinct().Count() >= WaitlistErrors.MaxActiveDays)
            return Result.Failure<WaitlistEntryResponse>(WaitlistErrors.TooManyDays);

        var entry = new WaitlistEntry
        {
            ClientId = clientId,
            Date = date,
            Part = request.Part,
            DurationMinutes = request.DurationMinutes
        };
        await uow.Waitlist.AddAsync(entry);

        try
        {
            await uow.SaveChangesAsync();
        }
        catch (UniqueConstraintViolationException)
        {
            // שתי לחיצות במקביל: האינדקס הייחודי עצר את השנייה
            return Result.Failure<WaitlistEntryResponse>(WaitlistErrors.AlreadyJoined);
        }

        logger.LogInformation("לקוחה {ClientId} נרשמה לרשימת ההמתנה ל-{Date:dd/MM/yyyy} ({Part}, {Duration} דק')",
            clientId, date, request.Part, request.DurationMinutes);
        return ToResponse(entry);
    }

    public async Task<Result<List<WaitlistEntryResponse>>> GetMineAsync(Guid clientId)
    {
        var entries = await uow.Waitlist.GetActiveByClientAsync(clientId, IsraelClock.Now.Date);
        return entries.Select(ToResponse).ToList();
    }

    public async Task<Result> LeaveAsync(Guid clientId, Guid entryId)
    {
        var entry = await uow.Waitlist.GetByIdAsync(entryId);
        if (entry == null) return Result.Failure(WaitlistErrors.NotFound);
        if (entry.ClientId != clientId) return Result.Failure(WaitlistErrors.NotYours);

        uow.Waitlist.Remove(entry);
        await uow.SaveChangesAsync();
        return Result.Success();
    }

    // ── משימת הרקע: התפנה מקום ──────────────────────────────────────────────

    public async Task<int> NotifyDayAsync(DateTime date)
    {
        int sent = 0;
        await NotifyLock.WaitAsync();
        try
        {
            var now = IsraelClock.Now;
            var day = DateTimeHelpers.AsUtc(date.Date);
            if (day < now.Date) return 0;

            var entries = (await uow.Waitlist.GetForDayWithClientsAsync(day))
                .Where(e => e.EmailsSent < WaitlistEntry.MaxEmails)
                .ToList();
            if (entries.Count == 0) return 0;

            var settings = await uow.Settings.GetSettingsAsync();
            if (settings == null) return 0;

            // משמרות פרטיות לא פתוחות ללקוחות – לא מודיעים עליהן
            var shifts = BookingRules.BookableShifts(await uow.Shifts.GetSortedShiftsByDateAsync(day), includePrivate: false);
            var apps = (await uow.Appointments.GetActiveAppointmentsByDateAsync(day)).ToList();

            var businessName = string.IsNullOrWhiteSpace(settings.BusinessName) ? "SmartClinic" : settings.BusinessName!;
            var siteUrl = config["AllowedOrigins:0"];

            // החישוב תלוי רק במשך, ולכן מחושב פעם אחת לכל משך
            var dayByDuration = new Dictionary<int, DayStartTimes>();

            foreach (var entry in entries)
            {
                var client = entry.Client;
                if (client == null || client.Role != UserRole.Client || string.IsNullOrWhiteSpace(client.Email)) continue;

                // יש לה כבר תור ביום הזה (למשל קבעה מהמייל הקודם) – לא צריך להודיע לה
                if (apps.Any(a => a.ClientId == entry.ClientId)) continue;

                if (!dayByDuration.TryGetValue(entry.DurationMinutes, out var dayTimes))
                {
                    dayTimes = availability.BuildDayStartTimes(day, shifts, apps, settings, entry.DurationMinutes, now);
                    dayByDuration[entry.DurationMinutes] = dayTimes;
                }
                if (dayTimes.Status != DayBookingStatus.Open) continue;

                var part = entry.Part == WaitlistDayPart.Evening ? DayPart.Evening : DayPart.Morning;
                var times = dayTimes.Times.Where(t => t.Part == part).Select(t => t.Start).ToList();
                if (times.Count == 0) continue;

                // שולחים רק אם יש שעה שהתור בה לא נכלל בזמן שכבר נשלח לה.
                // מקום שרק הצטמצם (מישהי קבעה בתוכו) מזיז את השעות, אבל לא פותח זמן חדש
                var notified = ParseTimes(entry.NotifiedTimes);
                if (!HasNewTime(times, notified, entry.DurationMinutes)) continue;

                try
                {
                    var mail = EmailTemplates.WaitlistSlotsOpened(client.FullName, day, part == DayPart.Evening,
                        times, entry.DurationMinutes, businessName, siteUrl, client.PreferredLanguage);
                    await emailService.SendEmailAsync(client.Email, mail.Subject, mail.Body);
                }
                catch (Exception ex)
                {
                    // לא נספר ולא נרשם – בפעם הבאה שיתפנה מקום ננסה שוב
                    logger.LogError(ex, "שליחת מייל רשימת המתנה ל-{Email} נכשלה", client.Email);
                    continue;
                }

                notified.UnionWith(times.Select(TimeKey));
                entry.NotifiedTimes = string.Join(",", notified.Order(StringComparer.Ordinal));
                entry.EmailsSent++;
                entry.LastNotifiedAt = now;
                sent++;

                // נשמר מיד, רישום אחרי רישום: קריסה באמצע הלולאה לא תשלח שוב את מה שכבר יצא
                if (!await uow.Waitlist.RecordNotificationAsync(entry.Id, entry.NotifiedTimes, now))
                    logger.LogInformation("הרישום {EntryId} הוסר בזמן הבדיקה; המייל כבר נשלח", entry.Id);
            }

            logger.LogInformation("רשימת המתנה ל-{Date:dd/MM/yyyy}: נשלחו {Sent} מיילים", day, sent);
        }
        catch (Exception ex)
        {
            // לא זורקים הלאה: ניסיון חוזר של Hangfire היה עלול לשלוח שוב מיילים שכבר יצאו
            logger.LogError(ex, "בדיקת רשימת ההמתנה ל-{Date:dd/MM/yyyy} נכשלה", date);
        }
        finally
        {
            NotifyLock.Release();
        }
        return sent;
    }

    // ── מנהלת ──────────────────────────────────────────────────────────────

    public async Task<Result<List<AdminWaitlistEntryResponse>>> GetAdminRangeAsync(DateTime from, DateTime to)
    {
        var dayCount = (int)(to.Date - from.Date).TotalDays + 1;
        if (dayCount < 1 || dayCount > AvailabilityService.MaxRangeDays)
            return Result.Failure<List<AdminWaitlistEntryResponse>>(Error.Validation(
                "Range.Invalid",
                $"הטווח חייב להיות בין יום אחד ל-{AvailabilityService.MaxRangeDays} ימים, ותאריך הסיום לא יכול להיות לפני תאריך ההתחלה.",
                new Dictionary<string, object> { ["maxDays"] = AvailabilityService.MaxRangeDays }));

        var entries = await uow.Waitlist.GetRangeWithClientsAsync(
            DateTimeHelpers.AsUtc(from.Date), DateTimeHelpers.AsUtc(to.Date));

        return entries
            .Select(e => new AdminWaitlistEntryResponse(
                e.Id, e.ClientId, e.Client?.FullName ?? string.Empty, e.Client?.PhoneNumber ?? string.Empty,
                e.Date, e.Part, e.DurationMinutes, e.CreatedAt, e.EmailsSent, e.LastNotifiedAt))
            .ToList();
    }

    // ── עזרים ──────────────────────────────────────────────────────────────

    private static string TimeKey(DateTime t) => t.ToString("HH:mm", CultureInfo.InvariantCulture);

    /// <summary>חלק היום של שעה: מ-EveningStartTime ואילך ערב.</summary>
    private static WaitlistDayPart PartOf(DateTime start, SystemSettings settings) =>
        start.TimeOfDay >= settings.EveningStartTime ? WaitlistDayPart.Evening : WaitlistDayPart.Morning;

    /// <summary>
    /// האם יש שעה שהתור בה [t, t+משך] לא נכלל בזמן שכבר נשלח לה – כלומר באיחוד של
    /// [n, n+משך] על כל שעה n שנשלחה. שעה חדשה בתוך זמן שכבר נשלח (המקום רק הצטמצם) לא נחשבת.
    /// </summary>
    private static bool HasNewTime(List<DateTime> times, HashSet<string> notified, int duration)
    {
        // הזמן שכבר נשלח, כטווחי דקות ממוזגים
        var covered = new List<(int Start, int End)>();
        foreach (var start in notified
                     .Select(k => TimeSpan.TryParseExact(k, @"hh\:mm", CultureInfo.InvariantCulture, out var ts) ? (int?)ts.TotalMinutes : null)
                     .Where(m => m.HasValue).Select(m => m!.Value).Order())
        {
            int end = start + duration;
            if (covered.Count > 0 && start <= covered[^1].End)
                covered[^1] = (covered[^1].Start, Math.Max(covered[^1].End, end));
            else
                covered.Add((start, end));
        }

        return times.Any(t =>
        {
            int start = (int)t.TimeOfDay.TotalMinutes;
            return !covered.Any(c => c.Start <= start && start + duration <= c.End);
        });
    }

    private static HashSet<string> ParseTimes(string value) =>
        value.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).ToHashSet();

    private static WaitlistEntryResponse ToResponse(WaitlistEntry e) =>
        new(e.Id, e.Date, e.Part, e.DurationMinutes, e.CreatedAt, e.EmailsSent);
}
