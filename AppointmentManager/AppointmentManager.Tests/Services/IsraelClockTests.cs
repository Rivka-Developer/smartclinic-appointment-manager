// =====================================
// קובץ: IsraelClockTests.cs
// תפקיד: בודק ש"עכשיו" מחושב לפי שעון ישראל בלי תלות בשעון השרת,
//         ושהרישום נסגר בדיוק ב-23:00 שעון ישראל, בחורף ובקיץ.
// =====================================

using AppointmentManager.Application.Helpers;
using AppointmentManager.Domain.Common;
using AppointmentManager.Domain.Entities;
using Xunit;

namespace AppointmentManager.Tests.Services;

public class IsraelClockTests
{
    [Theory]
    [InlineData("2026-12-23T21:00:00", "2026-12-23T23:00:00")] // חורף: UTC+2
    [InlineData("2026-07-15T20:00:00", "2026-07-15T23:00:00")] // קיץ: UTC+3
    [InlineData("2026-12-23T22:30:00", "2026-12-24T00:30:00")] // מעבר ליום הבא
    public void FromUtc_ReturnsIsraelWallClock(string utc, string expected)
    {
        var result = IsraelClock.FromUtc(DateTime.Parse(utc));

        Assert.Equal(DateTime.Parse(expected), result);
        Assert.Equal(DateTimeKind.Utc, result.Kind);
    }

    [Theory]
    [InlineData("2026-12-23T20:59:00", "2026-12-24", false)] // חורף, 22:59 בישראל
    [InlineData("2026-12-23T21:00:00", "2026-12-24", true)]  // חורף, 23:00 בישראל
    [InlineData("2026-07-14T19:59:00", "2026-07-15", false)] // קיץ, 22:59 בישראל
    [InlineData("2026-07-14T20:00:00", "2026-07-15", true)]  // קיץ, 23:00 בישראל
    public void BookingCloses_At23IsraelTime(string utcNow, string date, bool closed)
    {
        var settings = new SystemSettings { LateBookingCutoffHour = 23 };
        var now = IsraelClock.FromUtc(DateTime.Parse(utcNow));

        Assert.Equal(closed, BookingRules.IsBookingClosed(DateTime.Parse(date), now, settings));
    }
}
