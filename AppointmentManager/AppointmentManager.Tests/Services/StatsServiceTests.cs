// =====================================
// קובץ: StatsServiceTests.cs
// שכבה: Tests → Services
// תפקיד: בדיקות לסטטיסטיקות של המנהלת (StatsService):
//         חלוקה לשעות, ביטולים, מגמה, לקוחות חדשות מול חוזרות, שעות שלא מתמלאות, ולידציה ומטמון.
// =====================================

using AppointmentManager.Application.Services;
using AppointmentManager.Domain;
using AppointmentManager.Domain.Common;
using AppointmentManager.Domain.Entities;
using AppointmentManager.Domain.Interfaces;
using Microsoft.Extensions.Caching.Memory;
using Moq;

namespace AppointmentManager.Tests.Services;

public class StatsServiceTests
{
    /// <summary>יום ראשון</summary>
    private static readonly DateTime Sunday = DateTime.SpecifyKind(new DateTime(2026, 11, 1), DateTimeKind.Utc);

    private static WorkShift Shift(DateTime day, double from, double to) =>
        new() { Date = day, StartTime = TimeSpan.FromHours(from), EndTime = TimeSpan.FromHours(to) };

    private static Appointment App(DateTime start, int minutes, Guid? client = null, bool cancelled = false) =>
        new()
        {
            StartTime = start,
            DurationMinutes = minutes,
            ClientId = client ?? Guid.NewGuid(),
            Status = cancelled ? AppointmentStatus.Cancelled : AppointmentStatus.Scheduled
        };

    private static readonly HashSet<Guid> NoneReturning = [];

    [Fact]
    public void Build_SplitsShiftsAndAppointmentsIntoWholeHours()
    {
        var shifts = new[] { Shift(Sunday, 9.5, 11.25) };          // 09:30–11:15
        var apps = new[] { App(Sunday.AddHours(10).AddMinutes(30), 45) }; // 10:30–11:15

        var stats = StatsService.Build(Sunday, Sunday, shifts, apps, NoneReturning);

        Assert.Equal(
            [new(0, 9, 30, 0), new(0, 10, 60, 30), new(0, 11, 15, 15)],
            stats.Heatmap);
    }

    [Fact]
    public void Build_SumsTheSameWeekdayAndHourAcrossWeeks()
    {
        var nextSunday = Sunday.AddDays(7);
        var shifts = new[] { Shift(Sunday, 10, 11), Shift(nextSunday, 10, 11) };
        var apps = new[] { App(nextSunday.AddHours(10), 30) };

        var cell = Assert.Single(StatsService.Build(Sunday, nextSunday, shifts, apps, NoneReturning).Heatmap);

        Assert.Equal(new(0, 10, 120, 30), cell);
    }

    [Fact]
    public void Build_CancelledAppointmentsCountOnlyAsCancellations()
    {
        var client = Guid.NewGuid();
        var apps = new[]
        {
            App(Sunday.AddHours(10), 30, client),
            App(Sunday.AddHours(11), 60, client, cancelled: true),
            App(Sunday.AddHours(12), 60, cancelled: true)
        };

        var stats = StatsService.Build(Sunday, Sunday, [Shift(Sunday, 9, 13)], apps, NoneReturning);

        Assert.Equal(1, stats.Summary.Appointments);
        Assert.Equal(2, stats.Summary.Cancelled);
        Assert.Equal(30, stats.Summary.BookedMinutes);
        Assert.Equal(240, stats.Summary.ShiftMinutes);
        Assert.Equal(1, stats.Summary.UniqueClients); // מי שכל התורים שלה בוטלו לא נספרת
        Assert.Equal(0, stats.Heatmap.Single(c => c.Hour == 11).BookedMinutes);
    }

    [Fact]
    public void Build_SplitsClientsIntoNewAndReturning()
    {
        var returning = Guid.NewGuid();
        var newOne = Guid.NewGuid();
        var apps = new[]
        {
            App(Sunday.AddHours(9), 30, returning),
            App(Sunday.AddHours(10), 30, newOne),
            App(Sunday.AddDays(1).AddHours(10), 30, newOne) // שני תורים – עדיין לקוחה אחת
        };

        var stats = StatsService.Build(Sunday, Sunday.AddDays(1), [], apps, new HashSet<Guid> { returning });

        Assert.Equal(1, stats.Clients.New);
        Assert.Equal(1, stats.Clients.Returning);
    }

    [Fact]
    public void Build_ShortRange_TrendByWeek_IncludingEmptyWeeks()
    {
        var last = Sunday.AddDays(20); // שלושה שבועות
        var apps = new[] { App(Sunday.AddDays(15).AddHours(10), 30), App(Sunday.AddDays(16).AddHours(10), 30, cancelled: true) };

        var stats = StatsService.Build(Sunday, last, [], apps, NoneReturning);

        Assert.Equal("week", stats.TrendUnit);
        Assert.Equal([Sunday, Sunday.AddDays(7), Sunday.AddDays(14)], stats.Trend.Select(t => t.Start));
        Assert.Equal([0, 0, 1], stats.Trend.Select(t => t.Appointments));
        Assert.Equal([0, 0, 1], stats.Trend.Select(t => t.Cancelled));
    }

    [Fact]
    public void Build_LongRange_TrendByMonth()
    {
        var first = DateTime.SpecifyKind(new DateTime(2026, 9, 15), DateTimeKind.Utc);
        var last = DateTime.SpecifyKind(new DateTime(2026, 11, 30), DateTimeKind.Utc);

        var stats = StatsService.Build(first, last, [Shift(first.AddDays(20), 9, 12)], [], NoneReturning);

        Assert.Equal("month", stats.TrendUnit);
        Assert.Equal([9, 10, 11], stats.Trend.Select(t => t.Start.Month));
        Assert.Equal(180, stats.Trend[1].ShiftMinutes); // 5 באוקטובר
    }

    [Fact]
    public void Build_WeakSlots_OnlyHoursThatWereOpenEnoughAndHalfEmpty_EmptiestFirst()
    {
        var mon1 = Sunday.AddDays(1);
        var mon2 = mon1.AddDays(7);
        var shifts = new[] { Shift(mon1, 9, 12), Shift(mon2, 9, 12), Shift(Sunday, 16, 17) };
        var apps = new[]
        {
            App(mon1.AddHours(9), 60), App(mon2.AddHours(9), 60), // 9:00 מלאה
            App(mon1.AddHours(10), 30),                           // 10:00 – 25%
                                                                  // 11:00 – ריקה
        };                                                        // ראשון 16:00 – ריקה, אבל נפתחה רק פעם אחת

        var stats = StatsService.Build(Sunday, mon2, shifts, apps, NoneReturning);

        Assert.Equal([(1, 11), (1, 10)], stats.WeakSlots.Select(c => (c.DayOfWeek, c.Hour)));
    }

    [Fact]
    public async Task GetAdminStats_RejectsReversedOrTooLongRange()
    {
        var svc = new StatsService(new Mock<IUnitOfWork>().Object, new MemoryCache(new MemoryCacheOptions()));

        var reversed = await svc.GetAdminStatsAsync(Sunday, Sunday.AddDays(-1));
        var tooLong = await svc.GetAdminStatsAsync(Sunday, Sunday.AddDays(StatsErrors.MaxRangeDays));

        Assert.Equal("Stats.InvalidRange", reversed.Error.Code);
        Assert.Equal("Stats.InvalidRange", tooLong.Error.Code);
    }

    [Fact]
    public async Task GetAdminStats_SecondCallForTheSameRangeComesFromCache()
    {
        var uow = new Mock<IUnitOfWork>();
        var shifts = new Mock<IWorkShiftRepository>();
        var apps = new Mock<IAppointmentRepository>();
        uow.Setup(u => u.Shifts).Returns(shifts.Object);
        uow.Setup(u => u.Appointments).Returns(apps.Object);
        shifts.Setup(s => s.GetByDateRangeAsync(It.IsAny<DateTime>(), It.IsAny<DateTime>())).ReturnsAsync([]);
        apps.Setup(a => a.GetAllForStatsAsync(It.IsAny<DateTime>(), It.IsAny<DateTime>())).ReturnsAsync([]);
        apps.Setup(a => a.GetClientsWithAppointmentsBeforeAsync(It.IsAny<IReadOnlyCollection<Guid>>(), It.IsAny<DateTime>())).ReturnsAsync([]);
        var svc = new StatsService(uow.Object, new MemoryCache(new MemoryCacheOptions()));

        await svc.GetAdminStatsAsync(Sunday, Sunday.AddDays(6));
        var second = await svc.GetAdminStatsAsync(Sunday.AddHours(15), Sunday.AddDays(6)); // שעה ביום לא משנה

        Assert.True(second.IsSuccess);
        apps.Verify(a => a.GetAllForStatsAsync(Sunday, Sunday.AddDays(7)), Times.Once);
    }
}
