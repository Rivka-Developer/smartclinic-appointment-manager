// =====================================
// קובץ: CalendarLinksTests.cs
// שכבה: Tests → Helpers
// תפקיד: בדיקות לקישור "הוספה ליומן Google" ולכפתור שלו במייל האישור.
// =====================================

using AppointmentManager.Application.Helpers;

namespace AppointmentManager.Tests.Helpers;

public class CalendarLinksTests
{
    private static readonly DateTime Start = new(2026, 12, 27, 10, 30, 0, DateTimeKind.Utc);

    [Fact]
    public void GoogleCalendarUrl_KeepsWallClockTimeWithIsraelTimeZone()
    {
        var url = CalendarLinks.GoogleCalendarUrl("תור - SmartClinic", Start, 40);

        Assert.StartsWith("https://calendar.google.com/calendar/render?action=TEMPLATE", url);
        // השעה נשלחת כמו שהיא (בלי Z ובלי המרה ל-UTC), עם אזור הזמן של ישראל
        Assert.Contains("&dates=20261227T103000/20261227T111000", url);
        Assert.Contains("&ctz=Asia%2FJerusalem", url);
        Assert.Contains("&text=" + Uri.EscapeDataString("תור - SmartClinic"), url);
    }

    [Fact]
    public void GoogleCalendarUrl_EndPassesMidnight()
    {
        var url = CalendarLinks.GoogleCalendarUrl("x", new DateTime(2026, 12, 31, 23, 40, 0), 30);
        Assert.Contains("&dates=20261231T234000/20270101T001000", url);
    }

    [Theory]
    [InlineData("he", "הוספה ליומן Google", "תור - Bella")]
    [InlineData("en", "Add to Google Calendar", "Appointment - Bella")]
    public void BookingConfirmation_HasAddToCalendarButton(string lang, string label, string title)
    {
        var email = EmailTemplates.BookingConfirmation("Dana", Start, 40, 24, "Bella", lang);

        Assert.Contains(label, email.Body);
        // ה-& בקישור מקודד ל-&amp; בתוך ה-href
        Assert.Contains("text=" + Uri.EscapeDataString(title) + "&amp;dates=20261227T103000/20261227T111000", email.Body);
    }

    [Fact]
    public void CalendarEventTitle_EmptyBusinessName_FallsBackToSmartClinic()
    {
        Assert.Equal("תור - SmartClinic", EmailTemplates.CalendarEventTitle("  ", "he"));
    }

    [Fact]
    public void OtherEmails_HaveNoCalendarButton()
    {
        var email = EmailTemplates.BookingCancellation("Dana", Start, "Bella", "he");
        Assert.DoesNotContain("calendar.google.com", email.Body);
    }
}
