// =====================================
// קובץ: EmailTemplatesTests.cs
// שכבה: Tests → Helpers
// תפקיד: בדיקות לתבניות המייל הדו-לשוניות: שפה, כיוון, תאריכים וקידוד שמות.
// =====================================

using AppointmentManager.Application.Helpers;

namespace AppointmentManager.Tests.Helpers;

public class EmailTemplatesTests
{
    // 27/12/2026 = י"ז בטבת תשפ"ז
    private static readonly DateTime Start = new(2026, 12, 27, 10, 30, 0, DateTimeKind.Utc);

    [Fact]
    public void BookingConfirmation_English_IsLtrWithGregorianMainAndHebrewSub()
    {
        var email = EmailTemplates.BookingConfirmation("Dana", Start, 40, 24, "SmartClinic", "en");

        Assert.Equal("Appointment confirmed - SmartClinic", email.Subject);
        Assert.Contains("dir=\"ltr\"", email.Body);
        Assert.Contains("Sunday, December 27, 2026", email.Body);
        Assert.Contains("(17 Tevet 5787)", email.Body);
        Assert.Contains("40 minutes", email.Body);
        Assert.Contains("10:30", email.Body);
    }

    [Fact]
    public void BookingConfirmation_Hebrew_KeepsHebrewDateAndSubject()
    {
        var email = EmailTemplates.BookingConfirmation("דנה", Start, 40, 24, "SmartClinic", "he");

        Assert.Equal("אישור קביעת תור - SmartClinic", email.Subject);
        Assert.Contains("dir=\"rtl\"", email.Body);
        Assert.Contains("י\"ז בטבת", email.Body);
        Assert.Contains("(27/12/2026)", email.Body);
    }

    [Theory]
    [InlineData("he", "ביטול פחות מ-48 שעות לפני התור, או אי-הגעה, כרוכים בתשלום של 50% מעלות הטיפול")]
    [InlineData("en", "cancelling less than 48 hours before the appointment, or not showing up, incurs a charge of 50%")]
    public void BookingConfirmation_ShowsPolicyWithConfiguredHours(string lang, string expected)
    {
        var email = EmailTemplates.BookingConfirmation("Dana", Start, 40, 48, "SmartClinic", lang);

        Assert.Contains(expected, email.Body);
        Assert.DoesNotContain("לביטול או שינוי", email.Body);
        Assert.DoesNotContain("To cancel or change", email.Body);
    }

    [Theory]
    [InlineData("he", "תורים פנויים", "לביטול")]
    [InlineData("en", "Open slots", "To cancel")]
    public void AppointmentReminder_PointsToOpenSlotsInsteadOfCancelling(string lang, string expected, string removed)
    {
        var email = EmailTemplates.AppointmentReminder("Dana", Start, "SmartClinic", lang);

        Assert.Contains(expected, email.Body);
        Assert.DoesNotContain(removed, email.Body);
    }

    [Fact]
    public void UnknownLanguage_FallsBackToHebrew()
    {
        var email = EmailTemplates.BookingCancellation("דנה", Start, "SmartClinic", null);
        Assert.Equal("ביטול תור - SmartClinic", email.Subject);
    }

    [Fact]
    public void ClientName_IsHtmlEncoded()
    {
        var email = EmailTemplates.AppointmentReminder("<b>x</b>", Start, "SmartClinic", "en");
        Assert.DoesNotContain("<b>x</b>", email.Body);
        Assert.Contains("&lt;b&gt;x&lt;/b&gt;", email.Body);
    }

    [Fact]
    public void AdminDailyReport_Hebrew_SubjectHasHebrewAndGregorianDate()
    {
        var email = EmailTemplates.AdminDailyReport(Start.Date, [], "SmartClinic", "he");

        Assert.Contains("בטבת", email.Subject);
        Assert.Contains("27/12/2026", email.Subject);
    }

    [Fact]
    public void AdminDailyReport_English_UsesUnknownClientFallback()
    {
        var rows = new List<EmailTemplates.AppointmentReportRow>
        {
            new(Start, Start.AddMinutes(40), null)
        };

        var email = EmailTemplates.AdminDailyReport(Start.Date, rows, "SmartClinic", "en");

        Assert.Equal("Detailed report of tomorrow's appointments (Dec 27, 2026)", email.Subject);
        Assert.Contains("Unknown client", email.Body);
        Assert.Contains("40 min", email.Body);
        Assert.Contains("0:40 h", email.Body);
    }

    [Fact]
    public void HebrewMonth_InLeapYear_UsesAdarII()
    {
        // 10/03/2027 = א' באדר ב' תשפ"ז (שנה מעוברת)
        var email = EmailTemplates.BookingCancellation("Dana", new DateTime(2027, 3, 10, 9, 0, 0, DateTimeKind.Utc), "SmartClinic", "en");
        Assert.Contains("(1 Adar II 5787)", email.Body);
    }
}
