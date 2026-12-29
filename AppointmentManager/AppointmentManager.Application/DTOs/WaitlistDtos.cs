// =====================================
// קובץ: WaitlistDtos.cs
// שכבה: Application → DTOs
// תפקיד: בקשות ותשובות של רשימת ההמתנה.
// =====================================

using AppointmentManager.Domain;

namespace AppointmentManager.Application.DTOs;

/// <summary>הרשמה של לקוחה לרשימת ההמתנה ליום ולחלק יום.</summary>
public class JoinWaitlistRequest
{
    /// <summary>היום המבוקש (השעה מתעלמת).</summary>
    public DateTime Date { get; set; }

    public WaitlistDayPart Part { get; set; }

    /// <summary>משך התור שהיא צריכה, בדקות (5–120 בקפיצות של 5).</summary>
    public int DurationMinutes { get; set; }
}

/// <summary>רישום אחד של הלקוחה לרשימת ההמתנה.</summary>
/// <param name="EmailsSent">כמה מיילים כבר נשלחו לה על הרישום הזה (עד WaitlistEntry.MaxEmails).</param>
public record WaitlistEntryResponse(
    Guid Id,
    DateTime Date,
    WaitlistDayPart Part,
    int DurationMinutes,
    DateTime CreatedAt,
    int EmailsSent);

/// <summary>רישום לרשימת ההמתנה כפי שהמנהלת רואה אותו ביומן: עם פרטי הלקוחה.</summary>
public record AdminWaitlistEntryResponse(
    Guid Id,
    Guid ClientId,
    string ClientName,
    string ClientPhone,
    DateTime Date,
    WaitlistDayPart Part,
    int DurationMinutes,
    DateTime CreatedAt,
    int EmailsSent,
    DateTime? LastNotifiedAt);
