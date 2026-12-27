// =====================================
// קובץ: FeedbackService.cs
// שכבה: Application → Services
// תפקיד: פניות מפס "האתר בהרצה" – בדיקת קלט ושליחה במייל לכתובת התמיכה.
//         הפניות לא נשמרות בבסיס הנתונים (אין צורך להעיר את Neon).
//         אם המייל נכשל – התוכן נכתב ללוג כדי שלא יאבד.
// =====================================

using System.Net.Mail;
using AppointmentManager.Application.DTOs;
using AppointmentManager.Application.Helpers;
using AppointmentManager.Application.Interfaces;
using AppointmentManager.Domain.Common;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace AppointmentManager.Application.Services;

public class FeedbackService(IEmailService email, IConfiguration config, ILogger<FeedbackService> logger) : IFeedbackService
{
    public const int MaxMessageLength = 2000;
    private static readonly string[] AllowedTypes = ["Bug", "Problem", "Suggestion"];

    public async Task<Result> SendAsync(FeedbackRequest request, FeedbackSender? sender, string? userAgent)
    {
        // בוט מילא את השדה המוסתר – עונים "נשלח" ולא שולחים כלום
        if (!string.IsNullOrWhiteSpace(request.Website))
        {
            logger.LogWarning("פנייה נחסמה (honeypot)");
            return Result.Success();
        }

        if (!AllowedTypes.Contains(request.Type))
            return Result.Failure(Error.Validation("Feedback.InvalidType", "יש לבחור סוג פנייה."));

        var message = request.Message?.Trim() ?? string.Empty;
        if (message.Length == 0)
            return Result.Failure(Error.Validation("Feedback.EmptyMessage", "יש לכתוב את תוכן הפנייה."));
        if (message.Length > MaxMessageLength)
            return Result.Failure(Error.Validation("Feedback.TooLong",
                $"הפנייה ארוכה מדי (עד {MaxMessageLength} תווים).",
                new Dictionary<string, object> { ["max"] = MaxMessageLength }));

        // מחוברת – הפרטים מהחשבון. אורחת – מה שמילאה בטופס (אופציונלי)
        var name = sender?.FullName ?? Clip(request.ContactName?.Trim(), 100);
        var contactEmail = sender?.Email ?? request.ContactEmail?.Trim();
        if (string.IsNullOrEmpty(contactEmail)) contactEmail = null;
        if (contactEmail != null && (contactEmail.Length > 254 || !MailAddress.TryCreate(contactEmail, out _)))
            return Result.Failure(Error.Validation("Feedback.InvalidEmail", "כתובת המייל אינה תקינה."));

        var supportEmail = config["Support:Email"];
        if (string.IsNullOrWhiteSpace(supportEmail))
        {
            logger.LogError("Support:Email לא מוגדר – פנייה לא נשלחה: {Type} {Message}", request.Type, message);
            return Result.Failure(Error.Failure("Feedback.SendFailed", "לא הצלחנו לשלוח את הפנייה. נסי שוב מאוחר יותר."));
        }

        var mail = FeedbackEmailTemplate.Build(new FeedbackEmailTemplate.FeedbackDetails(
            Type: request.Type,
            Message: message,
            SenderName: name,
            SenderEmail: contactEmail,
            Role: sender?.Role,
            PageUrl: Clip(request.PageUrl, 500),
            UserAgent: Clip(userAgent, 400),
            Language: Clip(request.Language, 5),
            SentAt: IsraelClock.Now));

        try
        {
            if (contactEmail != null)
                await email.SendEmailAsync(supportEmail, mail.Subject, mail.Body, replyTo: contactEmail);
            else
                await email.SendEmailAsync(supportEmail, mail.Subject, mail.Body);
        }
        catch (Exception ex)
        {
            // התוכן נשמר בלוג כדי שהפנייה לא תאבד
            logger.LogError(ex, "שליחת פנייה נכשלה: {Type} מאת {Name} <{Email}>: {Message}",
                request.Type, name, contactEmail, message);
            return Result.Failure(Error.Failure("Feedback.SendFailed", "לא הצלחנו לשלוח את הפנייה. נסי שוב מאוחר יותר."));
        }

        logger.LogInformation("פנייה נשלחה: {Type} מאת {Name}", request.Type, name ?? "אורחת");
        return Result.Success();
    }

    private static string? Clip(string? value, int max) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Length <= max ? value : value[..max];
}
