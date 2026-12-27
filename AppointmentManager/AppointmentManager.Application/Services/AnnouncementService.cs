// =====================================
// קובץ: AnnouncementService.cs
// שכבה: Application → Services
// תפקיד: הודעות כלליות מהמנהלת לכל הלקוחות.
//         - הודעה רגילה: מוצגת רק באתר.
//         - הודעה דחופה: מוצגת באתר ונשלחת גם במייל לכל הלקוחות הרשומות.
//
//         ההודעות הפעילות נשמרות במטמון, כי דף הבית של כל לקוחה מבקש אותן,
//         וכך רוב הבקשות לא מעירות את Neon. כל שינוי מנקה את המטמון.
//
//         השליחה במייל רצה ברקע (Hangfire), במנות של BatchSize לקוחות.
//         אחרי כל מנה נשמרים המונים ונקודת ההמשך (EmailCursor), ולכן:
//           - הפעלה מחדש של השרת באמצע ממשיכה מאותה נקודה (ResumePendingEmailsAsync);
//           - אף לקוחה לא מקבלת את אותה הודעה פעמיים.
//         בין מייל למייל יש השהיה קצרה, כדי לא לחרוג ממגבלות שרת ה-SMTP.
// =====================================

using AppointmentManager.Application.DTOs;
using AppointmentManager.Application.Helpers;
using AppointmentManager.Application.Interfaces;
using AppointmentManager.Domain;
using AppointmentManager.Domain.Common;
using AppointmentManager.Domain.Entities;
using AppointmentManager.Domain.Interfaces;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace AppointmentManager.Application.Services;

public class AnnouncementService(
    IUnitOfWork uow,
    IEmailService emailService,
    IAnnouncementEmailQueue emailQueue,
    IMemoryCache cache,
    IConfiguration config,
    ILogger<AnnouncementService> logger) : IAnnouncementService
{
    public const string ActiveCacheKey = "ActiveAnnouncements";

    /// <summary>כמה לקוחות בכל מנה לפני שמירת ההתקדמות.</summary>
    public const int BatchSize = 20;

    /// <summary>השהיה בין מייל למייל (מילישניות). ניתן לשינוי ב-Announcements:EmailDelayMs.</summary>
    private int EmailDelayMs =>
        int.TryParse(config["Announcements:EmailDelayMs"], out var ms) && ms >= 0 ? ms : 300;

    private static DateOnly Today => DateOnly.FromDateTime(IsraelClock.Now);

    /// <summary>הרשימה במטמון שייכת ליום מסוים – ביום חדש טוענים מחדש (הודעות שפג תוקפן יורדות).</summary>
    private sealed record CachedActive(DateOnly Day, List<AnnouncementResponse> Items);

    // ── הצגה באתר ───────────────────────────────────────────────────────────

    public async Task<Result<List<AnnouncementResponse>>> GetActiveAsync()
    {
        var today = Today;
        if (cache.TryGetValue(ActiveCacheKey, out CachedActive? cached) && cached!.Day == today)
            return cached.Items;

        var items = (await uow.Announcements.GetActiveAsync(today)).Select(ToResponse).ToList();
        cache.Set(ActiveCacheKey, new CachedActive(today, items), TimeSpan.FromHours(6));
        return items;
    }

    // ── ניהול ───────────────────────────────────────────────────────────────

    public async Task<Result<AdminAnnouncementsResponse>> GetAllAdminAsync()
    {
        var today = Today;
        var all = await uow.Announcements.GetAllAsync();
        var recipients = await uow.Users.CountEmailRecipientsAsync();
        return new AdminAnnouncementsResponse(all.Select(a => ToAdminResponse(a, today)).ToList(), recipients);
    }

    public async Task<Result<AdminAnnouncementResponse>> CreateAsync(CreateAnnouncementRequest request)
    {
        var title = request.Title?.Trim() ?? string.Empty;
        var body = request.Body?.Trim() ?? string.Empty;
        var error = Validate(title, body);
        if (error != null) return Result.Failure<AdminAnnouncementResponse>(error);
        if (request.ExpiresOn.HasValue && request.ExpiresOn.Value < Today)
            return Result.Failure<AdminAnnouncementResponse>(AnnouncementErrors.ExpiryInPast);

        var announcement = new Announcement
        {
            Title = title,
            Body = body,
            IsUrgent = request.IsUrgent,
            ExpiresOn = request.ExpiresOn
        };
        if (request.IsUrgent)
            await StartEmailAsync(announcement);

        await uow.Announcements.AddAsync(announcement);
        await uow.SaveChangesAsync();
        cache.Remove(ActiveCacheKey);

        // השליחה מוזמנת רק אחרי שההודעה נשמרה, כדי שהג'וב ימצא אותה
        if (request.IsUrgent) emailQueue.Enqueue(announcement.Id);

        logger.LogInformation("הודעה כללית פורסמה: {Title} (דחופה: {Urgent})", title, request.IsUrgent);
        return ToAdminResponse(announcement, Today);
    }

    public async Task<Result<AdminAnnouncementResponse>> UpdateAsync(Guid id, UpdateAnnouncementRequest request)
    {
        var announcement = await uow.Announcements.GetByIdAsync(id);
        if (announcement == null) return Result.Failure<AdminAnnouncementResponse>(AnnouncementErrors.NotFound);

        var title = request.Title?.Trim() ?? string.Empty;
        var body = request.Body?.Trim() ?? string.Empty;
        var error = Validate(title, body);
        if (error != null) return Result.Failure<AdminAnnouncementResponse>(error);

        // תאריך סיום בעבר נבדק רק כשמשנים אותו – כך אפשר לתקן טעות בהודעה שכבר ירדה
        if (request.ExpiresOn != announcement.ExpiresOn && request.ExpiresOn.HasValue && request.ExpiresOn.Value < Today)
            return Result.Failure<AdminAnnouncementResponse>(AnnouncementErrors.ExpiryInPast);

        announcement.Title = title;
        announcement.Body = body;
        announcement.ExpiresOn = request.ExpiresOn;
        announcement.UpdatedAt = IsraelClock.Now;

        await uow.SaveChangesAsync();
        cache.Remove(ActiveCacheKey);
        return ToAdminResponse(announcement, Today);
    }

    public async Task<Result> DeleteAsync(Guid id)
    {
        var announcement = await uow.Announcements.GetByIdAsync(id);
        if (announcement == null) return Result.Failure(AnnouncementErrors.NotFound);

        // אם השליחה במייל עוד רצה – הג'וב יגלה שההודעה נמחקה ויעצור אחרי המנה הנוכחית
        uow.Announcements.Remove(announcement);
        await uow.SaveChangesAsync();
        cache.Remove(ActiveCacheKey);
        return Result.Success();
    }

    public async Task<Result<AdminAnnouncementResponse>> SendEmailAsync(Guid id)
    {
        var announcement = await uow.Announcements.GetByIdAsync(id);
        if (announcement == null) return Result.Failure<AdminAnnouncementResponse>(AnnouncementErrors.NotFound);
        if (announcement.EmailStatus != AnnouncementEmailStatus.None)
            return Result.Failure<AdminAnnouncementResponse>(AnnouncementErrors.AlreadyEmailed);
        if (!announcement.IsActiveOn(Today))
            return Result.Failure<AdminAnnouncementResponse>(AnnouncementErrors.Expired);

        announcement.IsUrgent = true;
        await StartEmailAsync(announcement);

        // שתי לחיצות במקביל: EmailStatus הוא Concurrency Token, אז השמירה השנייה תיכשל (409)
        await uow.SaveChangesAsync();
        cache.Remove(ActiveCacheKey); // ההודעה עכשיו דחופה – מודגשת באתר
        emailQueue.Enqueue(announcement.Id);

        logger.LogInformation("הודעה כללית נשלחת במייל: {Title}", announcement.Title);
        return ToAdminResponse(announcement, Today);
    }

    // ── משימת הרקע ──────────────────────────────────────────────────────────

    public async Task DeliverEmailsAsync(Guid id)
    {
        try
        {
            var announcement = await uow.Announcements.GetByIdAsync(id);
            if (announcement == null || announcement.EmailStatus != AnnouncementEmailStatus.Sending) return;

            var settings = await uow.Settings.GetSettingsAsync();
            var businessName = string.IsNullOrWhiteSpace(settings?.BusinessName) ? "SmartClinic" : settings!.BusinessName!;
            var siteUrl = config["AllowedOrigins:0"];
            var delay = EmailDelayMs;

            while (true)
            {
                var batch = await uow.Users.GetEmailRecipientsBatchAsync(announcement.EmailCursor, BatchSize);
                if (batch.Count == 0) break;

                foreach (var user in batch)
                {
                    try
                    {
                        var mail = EmailTemplates.Announcement(user.FullName, announcement.Title, announcement.Body,
                            businessName, siteUrl, user.PreferredLanguage);
                        await emailService.SendEmailAsync(user.Email, mail.Subject, mail.Body);
                        announcement.EmailSentCount++;
                    }
                    catch (Exception ex)
                    {
                        // כשל אצל לקוחה אחת נספר וממשיכים – לא מנסים שוב, כדי לא לשלוח פעמיים
                        logger.LogError(ex, "שליחת הודעה כללית {AnnouncementId} ל-{Email} נכשלה", id, user.Email);
                        announcement.EmailFailedCount++;
                    }
                    announcement.EmailCursor = user.Id;
                    if (delay > 0) await Task.Delay(delay);
                }

                if (!await TrySaveProgressAsync(id)) return;
            }

            announcement.EmailStatus = AnnouncementEmailStatus.Sent;
            announcement.EmailCompletedAt = IsraelClock.Now;
            // לקוחות שנרשמו בזמן השליחה קיבלו גם הן – המספר הסופי הוא מי שטופלה בפועל
            announcement.EmailRecipients = announcement.EmailSentCount + announcement.EmailFailedCount;
            if (!await TrySaveProgressAsync(id)) return;

            logger.LogInformation("הודעה כללית {AnnouncementId} נשלחה: {Sent} הצליחו, {Failed} נכשלו",
                id, announcement.EmailSentCount, announcement.EmailFailedCount);
        }
        catch (Exception ex)
        {
            // לא זורקים הלאה: ניסיון חוזר של Hangfire היה מתחיל מחדש בלי צורך.
            // ההתקדמות שמורה, והשליחה תמשיך בהפעלה הבאה של השרת.
            logger.LogError(ex, "שליחת ההודעה הכללית {AnnouncementId} נעצרה", id);
        }
    }

    public async Task ResumePendingEmailsAsync()
    {
        foreach (var id in await uow.Announcements.GetSendingIdsAsync())
        {
            logger.LogInformation("ממשיכה שליחה של הודעה כללית {AnnouncementId} אחרי הפעלת השרת", id);
            emailQueue.Enqueue(id);
        }
    }

    // ── עזרים ──────────────────────────────────────────────────────────────

    /// <summary>שומר את ההתקדמות. false = ההודעה נמחקה בינתיים, ועוצרים.</summary>
    private async Task<bool> TrySaveProgressAsync(Guid id)
    {
        try
        {
            await uow.SaveChangesAsync();
            return true;
        }
        catch (ConcurrencyConflictException)
        {
            logger.LogInformation("ההודעה הכללית {AnnouncementId} נמחקה במהלך השליחה – השליחה נעצרה", id);
            return false;
        }
    }

    private async Task StartEmailAsync(Announcement announcement)
    {
        announcement.EmailStatus = AnnouncementEmailStatus.Sending;
        announcement.EmailRecipients = await uow.Users.CountEmailRecipientsAsync();
        announcement.EmailStartedAt = IsraelClock.Now;
    }

    private static Error? Validate(string title, string body)
    {
        if (title.Length == 0) return AnnouncementErrors.TitleRequired;
        if (title.Length > AnnouncementErrors.TitleMaxLength) return AnnouncementErrors.TitleTooLong;
        if (body.Length == 0) return AnnouncementErrors.BodyRequired;
        if (body.Length > AnnouncementErrors.BodyMaxLength) return AnnouncementErrors.BodyTooLong;
        return null;
    }

    private static AnnouncementResponse ToResponse(Announcement a) =>
        new(a.Id, a.Title, a.Body, a.IsUrgent, a.CreatedAt, a.ExpiresOn);

    private static AdminAnnouncementResponse ToAdminResponse(Announcement a, DateOnly today) =>
        new(a.Id, a.Title, a.Body, a.IsUrgent, a.CreatedAt, a.UpdatedAt, a.ExpiresOn, a.IsActiveOn(today),
            a.EmailStatus.ToString(), a.EmailRecipients, a.EmailSentCount, a.EmailFailedCount, a.EmailCompletedAt);
}
