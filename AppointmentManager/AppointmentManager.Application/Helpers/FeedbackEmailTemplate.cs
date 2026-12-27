// =====================================
// קובץ: FeedbackEmailTemplate.cs
// שכבה: Application → Helpers
// תפקיד: מייל פנייה מפס "האתר בהרצה" אל המפתחת. תמיד בעברית –
//         הנמענת היא צוות התמיכה ולא הלקוחה.
//         כל ערך שהגיע מהמשתמשת עובר קידוד HTML, כדי שלא יוזרק HTML למייל.
// =====================================

using System.Net;
using System.Text;

namespace AppointmentManager.Application.Helpers;

public static class FeedbackEmailTemplate
{
    /// <summary>שם וצבע לכל סוג פנייה.</summary>
    private static (string Label, string Color) TypeInfo(string type) => type switch
    {
        "Bug"        => ("תקלה", "#dc2626"),
        "Problem"    => ("בעיה", "#d97706"),
        "Suggestion" => ("הצעה לשיפור", "#059669"),
        _            => ("פנייה", "#1e3a5f")
    };

    private static string Enc(string? value) => WebUtility.HtmlEncode(value ?? string.Empty);

    public record FeedbackDetails(
        string Type,
        string Message,
        string? SenderName,
        string? SenderEmail,
        string? Role,         // null = אורחת (לא מחוברת)
        string? PageUrl,
        string? UserAgent,
        string? Language,
        DateTime SentAt);

    public static EmailTemplates.EmailMessage Build(FeedbackDetails d)
    {
        var (label, color) = TypeInfo(d.Type);
        var who = string.IsNullOrWhiteSpace(d.SenderName) ? "אורחת ללא שם" : d.SenderName!;
        var subject = $"{label} מהאתר – {who}";

        var role = d.Role switch
        {
            "Admin"  => "מנהלת",
            "Client" => "לקוחה",
            null     => "אורחת (לא מחוברת)",
            _        => d.Role
        };

        // שורות פרטים – רק מה שקיים
        var rows = new StringBuilder();
        void Row(string name, string? value, bool ltr = false)
        {
            if (string.IsNullOrWhiteSpace(value)) return;
            var dir = ltr ? " dir=\"ltr\" style=\"text-align:left;word-break:break-all\"" : "";
            rows.Append($"<tr><td style=\"padding:6px 0;color:#6b7280;white-space:nowrap;vertical-align:top\">{name}</td>" +
                        $"<td style=\"padding:6px 12px 6px 0;color:#111827\"{dir}>{Enc(value)}</td></tr>");
        }
        Row("שם", d.SenderName);
        Row("מייל לחזרה", d.SenderEmail, ltr: true);
        Row("סוג משתמשת", role);
        Row("עמוד", d.PageUrl, ltr: true);
        Row("שפת ממשק", d.Language == "en" ? "אנגלית" : d.Language == "he" ? "עברית" : d.Language);
        Row("דפדפן", d.UserAgent, ltr: true);
        Row("נשלח", d.SentAt.ToString("dd/MM/yyyy HH:mm"));

        // שבירות שורה בהודעה נשמרות – אחרי הקידוד
        var message = Enc(d.Message).Replace("\r\n", "\n").Replace("\n", "<br>");

        var replyHint = string.IsNullOrWhiteSpace(d.SenderEmail)
            ? "<p style=\"margin:16px 0 0;color:#6b7280;font-size:13px\">הפונה לא השאירה מייל לחזרה.</p>"
            : "<p style=\"margin:16px 0 0;color:#6b7280;font-size:13px\">אפשר פשוט ללחוץ \"השב\" – התשובה תגיע ישירות לפונה.</p>";

        var body = $"""
        <!DOCTYPE html>
        <html dir="rtl" lang="he">
        <body style="margin:0;padding:24px;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif">
          <div style="max-width:600px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 12px rgba(0,0,0,.06)">
            <div style="background:{color};color:#fff;padding:18px 24px;font-size:18px;font-weight:bold">
              {label} חדשה מהאתר
            </div>
            <div style="padding:24px">
              <div style="background:#f8fafc;border-right:4px solid {color};border-radius:8px;padding:16px;font-size:15px;line-height:1.7;color:#111827">
                {message}
              </div>
              <table style="width:100%;margin-top:20px;font-size:14px;border-collapse:collapse">{rows}</table>
              {replyHint}
            </div>
          </div>
        </body>
        </html>
        """;

        return new EmailTemplates.EmailMessage(subject, body);
    }
}
