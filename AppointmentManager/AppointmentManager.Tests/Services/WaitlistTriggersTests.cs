// =====================================
// קובץ: WaitlistTriggersTests.cs
// שכבה: Tests → Services
// תפקיד: בדיקות לחיבורים של רשימת ההמתנה מחוץ לשירות עצמו:
//         הוספה ועדכון של משמרת מפעילים בדיקה מיד, מחיקה לא;
//         טווח הרישומים ליומן המנהלת; ושורת הממתינות בדוח היומי.
// =====================================

using AppointmentManager.Application.DTOs;
using AppointmentManager.Application.Helpers;
using AppointmentManager.Application.Interfaces;
using AppointmentManager.Application.Services;
using AppointmentManager.Domain;
using AppointmentManager.Domain.Common;
using AppointmentManager.Domain.Entities;
using AppointmentManager.Domain.Interfaces;
using AutoMapper;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;

namespace AppointmentManager.Tests.Services;

public class WaitlistTriggersTests
{
    private readonly Mock<IUnitOfWork> _uow = new();
    private readonly Mock<IWorkShiftRepository> _shifts = new();
    private readonly Mock<IWaitlistRepository> _waitlist = new();
    private readonly Mock<IMapper> _mapper = new();
    private readonly Mock<IWaitlistNotificationQueue> _queue = new();

    private static readonly DateTime Monday = FutureMonday();

    private static DateTime FutureMonday()
    {
        var d = IsraelClock.Now.Date.AddDays(14);
        d = d.AddDays(1 - (int)d.DayOfWeek);
        return DateTime.SpecifyKind(d, DateTimeKind.Utc);
    }

    public WaitlistTriggersTests()
    {
        _uow.Setup(u => u.Shifts).Returns(_shifts.Object);
        _uow.Setup(u => u.Waitlist).Returns(_waitlist.Object);
        _shifts.Setup(s => s.GetSortedShiftsByDateAsync(It.IsAny<DateTime>())).ReturnsAsync([]);
        _mapper.Setup(m => m.Map<WorkShift>(It.IsAny<WorkShiftRequest>())).Returns(new WorkShift());
    }

    private WorkShiftService ShiftService() => new(_uow.Object, _mapper.Object, _queue.Object);

    private static WorkShiftRequest Request(DateTime date) =>
        new(date, new TimeSpan(9, 0, 0), new TimeSpan(13, 0, 0));

    // ── משמרות ──────────────────────────────────────────────────────────────

    [Fact]
    public async Task AddShift_EnqueuesWaitlistCheckForThatDay()
    {
        var result = await ShiftService().AddWorkShiftAsync(Request(Monday));

        Assert.True(result.IsSuccess);
        _queue.Verify(q => q.Enqueue(Monday), Times.Once);
    }

    [Fact]
    public async Task AddShift_Invalid_DoesNotEnqueue()
    {
        await ShiftService().AddWorkShiftAsync(Request(Monday.AddDays(4))); // שישי

        _queue.Verify(q => q.Enqueue(It.IsAny<DateTime>()), Times.Never);
    }

    [Fact]
    public async Task UpdateShift_EnqueuesWaitlistCheckForNewDay()
    {
        var shift = new WorkShift { Date = Monday, StartTime = new TimeSpan(9, 0, 0), EndTime = new TimeSpan(11, 0, 0) };
        _shifts.Setup(s => s.GetByIdAsync(shift.Id)).ReturnsAsync(shift);

        var result = await ShiftService().UpdateWorkShiftAsync(shift.Id, Request(Monday.AddDays(1)));

        Assert.True(result.IsSuccess);
        _queue.Verify(q => q.Enqueue(Monday.AddDays(1)), Times.Once);
    }

    [Fact]
    public async Task AddPrivateShift_DoesNotEnqueue()
    {
        _mapper.Setup(m => m.Map<WorkShift>(It.IsAny<WorkShiftRequest>())).Returns(new WorkShift { IsPrivate = true });

        var result = await ShiftService().AddWorkShiftAsync(Request(Monday) with { IsPrivate = true });

        Assert.True(result.IsSuccess);
        _queue.Verify(q => q.Enqueue(It.IsAny<DateTime>()), Times.Never);
    }

    [Fact]
    public async Task UpdateShift_StillPrivate_DoesNotEnqueue()
    {
        var shift = new WorkShift { Date = Monday, StartTime = new TimeSpan(9, 0, 0), EndTime = new TimeSpan(11, 0, 0), IsPrivate = true };
        _shifts.Setup(s => s.GetByIdAsync(shift.Id)).ReturnsAsync(shift);

        var result = await ShiftService().UpdateWorkShiftAsync(shift.Id, Request(Monday) with { IsPrivate = true });

        Assert.True(result.IsSuccess);
        _queue.Verify(q => q.Enqueue(It.IsAny<DateTime>()), Times.Never);
    }

    [Fact]
    public async Task DeleteShift_DoesNotEnqueue()
    {
        await ShiftService().DeleteWorkShiftAsync(Guid.NewGuid());

        _queue.Verify(q => q.Enqueue(It.IsAny<DateTime>()), Times.Never);
    }

    // ── יומן המנהלת ─────────────────────────────────────────────────────────

    private WaitlistService WaitlistService() =>
        new(_uow.Object, new AvailabilityService(null!, null!), new Mock<IEmailService>().Object,
            new Mock<IConfiguration>().Object, NullLogger<WaitlistService>.Instance);

    [Fact]
    public async Task AdminRange_ReturnsEntriesWithClientDetails()
    {
        var client = new User { FullName = "רחל", PhoneNumber = "0501234567", Email = "r@test.com", Role = UserRole.Client };
        var entry = new WaitlistEntry { ClientId = client.Id, Client = client, Date = Monday, Part = WaitlistDayPart.Evening, DurationMinutes = 40 };
        _waitlist.Setup(w => w.GetRangeWithClientsAsync(Monday, Monday.AddDays(6))).ReturnsAsync([entry]);

        var result = await WaitlistService().GetAdminRangeAsync(Monday, Monday.AddDays(6));

        var row = Assert.Single(result.Value);
        Assert.Equal("רחל", row.ClientName);
        Assert.Equal("0501234567", row.ClientPhone);
        Assert.Equal(WaitlistDayPart.Evening, row.Part);
    }

    [Fact]
    public async Task AdminRange_TooLong_Fails()
    {
        var result = await WaitlistService().GetAdminRangeAsync(Monday, Monday.AddDays(AvailabilityService.MaxRangeDays));

        Assert.Equal("Range.Invalid", result.Error.Code);
    }

    // ── הדוח היומי ──────────────────────────────────────────────────────────

    [Fact]
    public void DailyReport_WithWaiting_ShowsWaitlistLine()
    {
        var waiting = new List<EmailTemplates.WaitlistReportRow> { new("<רחל>", true, 30), new("לאה", false, 45) };

        var mail = EmailTemplates.AdminDailyReport(Monday, [], "קליניקה", Languages.Hebrew, waiting);

        Assert.Contains("ממתינות ברשימת ההמתנה (2)", mail.Body);
        Assert.Contains("&lt;רחל&gt;", mail.Body);
        Assert.Contains("לאה", mail.Body);
    }

    [Fact]
    public void DailyReport_WithoutWaiting_HasNoWaitlistLine()
    {
        var mail = EmailTemplates.AdminDailyReport(Monday, [], "Clinic", Languages.English);

        Assert.DoesNotContain("On the waitlist", mail.Body);
    }
}
