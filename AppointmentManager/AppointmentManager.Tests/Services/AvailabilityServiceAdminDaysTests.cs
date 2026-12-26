// =====================================
// קובץ: AvailabilityServiceAdminDaysTests.cs
// שכבה: Tests → Services
// תפקיד: בדיקות ליומן המנהלת בקריאה אחת לשבוע (BuildAdminDays / admin-week).
// =====================================

using AppointmentManager.Application.Services;
using AppointmentManager.Domain;
using AppointmentManager.Domain.Entities;

namespace AppointmentManager.Tests.Services;

public class AvailabilityServiceAdminDaysTests
{
    private static readonly AvailabilityService PureSvc = new(null!, null!);

    private static SystemSettings Settings => new()
    {
        BufferTime = 10,
        MinGapSize = 15,
        MorningMaxDuration = 120,
        EveningMaxDuration = 40,
        EveningStartTime = new TimeSpan(16, 0, 0),
        LateBookingCutoffHour = 23
    };

    private static readonly DateTime Sunday = new(2026, 5, 31, 0, 0, 0, DateTimeKind.Utc);
    private static readonly DateTime LongBefore = new(2026, 5, 1, 12, 0, 0);

    private static WorkShift Shift(DateTime date, int startHour, int endHour) =>
        new() { Id = Guid.NewGuid(), Date = date.Date, StartTime = new TimeSpan(startHour, 0, 0), EndTime = new TimeSpan(endHour, 0, 0) };

    [Fact]
    public void BuildAdminDays_ReturnsEveryDayOfTheRange_EvenWithoutShifts()
    {
        var days = PureSvc.BuildAdminDays(Sunday, 7, [], [], Settings, LongBefore);

        Assert.Equal(7, days.Count);
        Assert.Equal(Sunday, days[0].Date);
        Assert.Equal(Sunday.AddDays(6), days[6].Date);
        Assert.All(days, d => { Assert.Empty(d.Shifts); Assert.Empty(d.FreeBlocks); });
    }

    [Fact]
    public void BuildAdminDays_PutsShiftsOnTheirDay_SortedByStart()
    {
        var monday = Sunday.AddDays(1);
        var days = PureSvc.BuildAdminDays(Sunday, 7, [Shift(monday, 17, 20), Shift(monday, 9, 12)], [], Settings, LongBefore);

        Assert.Empty(days[0].Shifts);
        Assert.Equal([new TimeSpan(9, 0, 0), new TimeSpan(17, 0, 0)], days[1].Shifts.Select(s => s.StartTime));
    }

    [Fact]
    public void BuildAdminDays_FreeBlocksSubtractAppointmentsAndBuffer()
    {
        var monday = Sunday.AddDays(1);
        var app = new Appointment { StartTime = monday.AddHours(10), DurationMinutes = 30, Status = AppointmentStatus.Scheduled };

        var day = PureSvc.BuildAdminDays(Sunday, 7, [Shift(monday, 9, 12)], [app], Settings, LongBefore)[1];

        // 09:00–10:00 פנוי, 10:00–10:40 תפוס (30 + באפר 10), 10:40–12:00 פנוי
        Assert.Equal(2, day.FreeBlocks.Count);
        Assert.Equal(monday.AddHours(9), day.FreeBlocks[0].Start);
        Assert.Equal(monday.AddHours(10), day.FreeBlocks[0].End);
        Assert.Equal(monday.AddHours(10).AddMinutes(40), day.FreeBlocks[1].Start);
    }

    [Fact]
    public void BuildAdminDays_Today_FreeBlockStartsNotBeforeNow()
    {
        var monday = Sunday.AddDays(1);
        var now = monday.AddHours(10).AddMinutes(2); // 10:02 → מעוגל ל-10:05

        var day = PureSvc.BuildAdminDays(Sunday, 7, [Shift(monday, 9, 12)], [], Settings, now)[1];

        Assert.Single(day.FreeBlocks);
        Assert.Equal(monday.AddHours(10).AddMinutes(5), day.FreeBlocks[0].Start);
    }
}
