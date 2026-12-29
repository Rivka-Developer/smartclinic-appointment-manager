// =====================================
// קובץ: WaitlistServiceTests.cs
// שכבה: Tests → Services
// תפקיד: בדיקות לרשימת ההמתנה (WaitlistService): הרשמה וכלליה, הסרה,
//         ובדיקת יום שהתפנה בו מקום – התאמה למשך ולחלק היום, ומניעת מיילים כפולים.
//         החישוב של השעות הפנויות הוא האמיתי (AvailabilityService.BuildDayStartTimes).
// =====================================

using AppointmentManager.Application.DTOs;
using AppointmentManager.Application.Helpers;
using AppointmentManager.Application.Interfaces;
using AppointmentManager.Application.Services;
using AppointmentManager.Domain;
using AppointmentManager.Domain.Common;
using AppointmentManager.Domain.Entities;
using AppointmentManager.Domain.Interfaces;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;

namespace AppointmentManager.Tests.Services;

public class WaitlistServiceTests
{
    private readonly Mock<IUnitOfWork> _uow = new();
    private readonly Mock<IWaitlistRepository> _waitlist = new();
    private readonly Mock<IUserRepository> _users = new();
    private readonly Mock<ISettingsRepository> _settingsRepo = new();
    private readonly Mock<IWorkShiftRepository> _shifts = new();
    private readonly Mock<IAppointmentRepository> _apps = new();
    private readonly Mock<IEmailService> _email = new();

    /// <summary>הגדרות בדיקה: באפר 10, חור מינימלי 15, ערב מ-16:00 עד 40 דקות, סגירה ב-23:00.</summary>
    private readonly SystemSettings _settings = new()
    {
        BusinessName = "קליניקה",
        BufferTime = 10,
        MinGapSize = 15,
        MorningMaxDuration = 120,
        EveningMaxDuration = 40,
        EveningStartTime = new TimeSpan(16, 0, 0),
        LateBookingCutoffHour = 23
    };

    // מצב היום שהמאגרים המדומים מחזירים (משתנה בתוך הטסט)
    private List<WaitlistEntry> _dayEntries = [];
    private List<WorkShift> _dayShifts = [];
    private List<Appointment> _dayApps = [];
    private List<WaitlistEntry> _clientActive = [];

    /// <summary>המיילים שנשלחו: נמען ונושא.</summary>
    private readonly List<(string To, string Subject, string Body)> _sent = [];

    /// <summary>יום שני עתידי (לפחות שבועיים קדימה), כדי שהטסטים לא יושפעו מהשעה שבה הם רצים.</summary>
    private static readonly DateTime Day = FutureMonday();

    private static DateTime FutureMonday()
    {
        var d = IsraelClock.Now.Date.AddDays(14);
        d = d.AddDays(1 - (int)d.DayOfWeek);
        return DateTime.SpecifyKind(d, DateTimeKind.Utc);
    }

    public WaitlistServiceTests()
    {
        _uow.Setup(u => u.Waitlist).Returns(_waitlist.Object);
        _uow.Setup(u => u.Users).Returns(_users.Object);
        _uow.Setup(u => u.Settings).Returns(_settingsRepo.Object);
        _uow.Setup(u => u.Shifts).Returns(_shifts.Object);
        _uow.Setup(u => u.Appointments).Returns(_apps.Object);

        _settingsRepo.Setup(s => s.GetSettingsAsync()).ReturnsAsync(() => _settings);
        _waitlist.Setup(w => w.GetForDayWithClientsAsync(It.IsAny<DateTime>())).ReturnsAsync(() => _dayEntries);
        _waitlist.Setup(w => w.GetActiveByClientAsync(It.IsAny<Guid>(), It.IsAny<DateTime>())).ReturnsAsync(() => _clientActive);
        _shifts.Setup(s => s.GetSortedShiftsByDateAsync(It.IsAny<DateTime>())).ReturnsAsync(() => _dayShifts);
        _apps.Setup(a => a.GetActiveAppointmentsByDateAsync(It.IsAny<DateTime>())).ReturnsAsync(() => _dayApps);
        _waitlist.Setup(w => w.RecordNotificationAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<DateTime>())).ReturnsAsync(true);

        _email.Setup(e => e.SendEmailAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>()))
              .Callback<string, string, string>((to, subject, body) => _sent.Add((to, subject, body)))
              .Returns(Task.CompletedTask);
    }

    private WaitlistService CreateService()
    {
        var config = new Mock<IConfiguration>();
        config.Setup(c => c["AllowedOrigins:0"]).Returns("https://site.test");
        // BuildDayStartTimes לא ניגש לבסיס הנתונים, ולכן אפשר לבנות את שירות הזמינות בלי תלויות
        var availability = new AvailabilityService(null!, null!);
        return new WaitlistService(_uow.Object, availability, _email.Object, config.Object,
            NullLogger<WaitlistService>.Instance);
    }

    private static User Client(int n, UserRole role = UserRole.Client) => new()
    {
        Id = new Guid($"00000000-0000-0000-0000-{n:D12}"),
        FullName = $"לקוחה {n}",
        Email = $"c{n}@test.com",
        Role = role
    };

    private void GivenUser(User user) => _users.Setup(u => u.GetByIdAsync(user.Id)).ReturnsAsync(user);

    private static WaitlistEntry Entry(User client, int duration, WaitlistDayPart part = WaitlistDayPart.Morning, DateTime? date = null) => new()
    {
        ClientId = client.Id,
        Client = client,
        Date = date ?? Day,
        Part = part,
        DurationMinutes = duration
    };

    private static WorkShift Shift(int startHour, int endHour) =>
        new() { Date = Day, StartTime = new TimeSpan(startHour, 0, 0), EndTime = new TimeSpan(endHour, 0, 0) };

    private static Appointment App(int hour, int duration, Guid? clientId = null) => new()
    {
        StartTime = Day.AddHours(hour),
        DurationMinutes = duration,
        ClientId = clientId ?? Guid.NewGuid(),
        Status = AppointmentStatus.Scheduled
    };

    private static JoinWaitlistRequest Join(DateTime date, int duration = 30, WaitlistDayPart part = WaitlistDayPart.Morning) =>
        new() { Date = date, DurationMinutes = duration, Part = part };

    // ── הרשמה ───────────────────────────────────────────────────────────────

    [Fact]
    public async Task Join_Valid_SavesEntry()
    {
        var client = Client(1);
        GivenUser(client);
        WaitlistEntry? added = null;
        _waitlist.Setup(w => w.AddAsync(It.IsAny<WaitlistEntry>())).Callback<WaitlistEntry>(e => added = e);

        var result = await CreateService().JoinAsync(client.Id, Join(Day.AddHours(15), 45, WaitlistDayPart.Morning));

        Assert.True(result.IsSuccess);
        Assert.NotNull(added);
        Assert.Equal(Day, added!.Date);          // השעה בבקשה מתעלמת
        Assert.Equal(45, added.DurationMinutes);
        Assert.Equal(client.Id, added.ClientId);
        Assert.Equal(0, result.Value.EmailsSent);
        _uow.Verify(u => u.SaveChangesAsync(), Times.Once);
    }

    [Fact]
    public async Task Join_DayWithoutShifts_IsAllowed()
    {
        // ללקוחה אין הבדל בין "תפוס" ל"אין משמרת" – ההרשמה לא בודקת משמרות בכלל
        var client = Client(1);
        GivenUser(client);

        var result = await CreateService().JoinAsync(client.Id, Join(Day));

        Assert.True(result.IsSuccess);
        _shifts.Verify(s => s.GetSortedShiftsByDateAsync(It.IsAny<DateTime>()), Times.Never);
    }

    [Fact]
    public async Task Join_PastDay_Fails()
    {
        var client = Client(1);
        GivenUser(client);

        var result = await CreateService().JoinAsync(client.Id, Join(IsraelClock.Now.Date.AddDays(-1)));

        Assert.Equal("Waitlist.PastDay", result.Error.Code);
    }

    [Fact]
    public async Task Join_Friday_Fails()
    {
        var client = Client(1);
        GivenUser(client);

        var result = await CreateService().JoinAsync(client.Id, Join(Day.AddDays(4)));

        Assert.Equal("Waitlist.Weekend", result.Error.Code);
    }

    [Fact]
    public async Task Join_BookingAlreadyClosed_Fails()
    {
        var client = Client(1);
        GivenUser(client);
        // סגירה 5 ימים לפני היום (שעה שלילית), כדי שיהיה תמיד יום חול קרוב שכבר נסגר
        _settings.LateBookingCutoffHour = -24 * 4;
        var date = Enumerable.Range(0, 5)
            .Select(i => DateTime.SpecifyKind(IsraelClock.Now.Date.AddDays(i), DateTimeKind.Utc))
            .First(d => !BookingRules.IsWeekend(d));

        var result = await CreateService().JoinAsync(client.Id, Join(date));

        Assert.Equal("Waitlist.BookingClosed", result.Error.Code);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(7)]
    [InlineData(125)]
    public async Task Join_InvalidDuration_Fails(int duration)
    {
        var client = Client(1);
        GivenUser(client);

        var result = await CreateService().JoinAsync(client.Id, Join(Day, duration));

        Assert.Equal("Duration.Invalid", result.Error.Code);
    }

    [Fact]
    public async Task Join_EveningLongerThanEveningMax_Fails()
    {
        var client = Client(1);
        GivenUser(client);

        var result = await CreateService().JoinAsync(client.Id, Join(Day, 60, WaitlistDayPart.Evening));

        Assert.Equal("Waitlist.DurationTooLongForPart", result.Error.Code);
        Assert.Equal(40, result.Error.Params!["max"]);
    }

    [Fact]
    public async Task Join_ManagedClient_Fails()
    {
        var managed = Client(1, UserRole.ManagedClient);
        GivenUser(managed);

        var result = await CreateService().JoinAsync(managed.Id, Join(Day));

        Assert.Equal("Waitlist.OnlyClients", result.Error.Code);
    }

    [Fact]
    public async Task Join_SameDayAndPartTwice_Fails()
    {
        var client = Client(1);
        GivenUser(client);
        _clientActive = [Entry(client, 30, WaitlistDayPart.Morning)];

        var result = await CreateService().JoinAsync(client.Id, Join(Day, 60, WaitlistDayPart.Morning));

        Assert.Equal("Waitlist.AlreadyJoined", result.Error.Code);
        _uow.Verify(u => u.SaveChangesAsync(), Times.Never);
    }

    [Fact]
    public async Task Join_HasAppointmentInSamePart_Fails()
    {
        var client = Client(1);
        GivenUser(client);
        _dayApps = [App(10, 30, client.Id)];

        var result = await CreateService().JoinAsync(client.Id, Join(Day, 30, WaitlistDayPart.Morning));

        Assert.Equal("Waitlist.HasAppointment", result.Error.Code);
        _uow.Verify(u => u.SaveChangesAsync(), Times.Never);
    }

    [Fact]
    public async Task Join_HasAppointmentInOtherPart_Fails()
    {
        // תור בבוקר חוסם גם הרשמה לערב: ההחלטה היא לכל היום
        var client = Client(1);
        GivenUser(client);
        _dayApps = [App(10, 30, client.Id)];

        var result = await CreateService().JoinAsync(client.Id, Join(Day, 30, WaitlistDayPart.Evening));

        Assert.Equal("Waitlist.HasAppointment", result.Error.Code);
        _uow.Verify(u => u.SaveChangesAsync(), Times.Never);
    }

    [Fact]
    public async Task Join_SixthDay_Fails()
    {
        var client = Client(1);
        GivenUser(client);
        _clientActive = Enumerable.Range(0, WaitlistErrors.MaxActiveDays)
            .Select(i => Entry(client, 30, date: Day.AddDays(7 * (i + 1))))
            .ToList();

        var result = await CreateService().JoinAsync(client.Id, Join(Day));

        Assert.Equal("Waitlist.TooManyDays", result.Error.Code);
    }

    [Fact]
    public async Task Join_OtherPartOfExistingDay_AtLimit_IsAllowed()
    {
        // בוקר וערב באותו יום נחשבים יום אחד
        var client = Client(1);
        GivenUser(client);
        _clientActive = Enumerable.Range(0, WaitlistErrors.MaxActiveDays)
            .Select(i => Entry(client, 30, date: Day.AddDays(7 * i)))
            .ToList();

        var result = await CreateService().JoinAsync(client.Id, Join(Day, 30, WaitlistDayPart.Evening));

        Assert.True(result.IsSuccess);
    }

    [Fact]
    public async Task Join_ConcurrentDuplicate_ReturnsAlreadyJoined()
    {
        var client = Client(1);
        GivenUser(client);
        _uow.Setup(u => u.SaveChangesAsync()).ThrowsAsync(new UniqueConstraintViolationException("dup", new Exception()));

        var result = await CreateService().JoinAsync(client.Id, Join(Day));

        Assert.Equal("Waitlist.AlreadyJoined", result.Error.Code);
    }

    // ── הסרה ────────────────────────────────────────────────────────────────

    [Fact]
    public async Task Leave_OwnEntry_Removes()
    {
        var client = Client(1);
        var entry = Entry(client, 30);
        _waitlist.Setup(w => w.GetByIdAsync(entry.Id)).ReturnsAsync(entry);

        var result = await CreateService().LeaveAsync(client.Id, entry.Id);

        Assert.True(result.IsSuccess);
        _waitlist.Verify(w => w.Remove(entry), Times.Once);
        _uow.Verify(u => u.SaveChangesAsync(), Times.Once);
    }

    [Fact]
    public async Task Leave_SomeoneElsesEntry_Fails()
    {
        var entry = Entry(Client(1), 30);
        _waitlist.Setup(w => w.GetByIdAsync(entry.Id)).ReturnsAsync(entry);

        var result = await CreateService().LeaveAsync(Client(2).Id, entry.Id);

        Assert.Equal("Waitlist.NotYours", result.Error.Code);
        _waitlist.Verify(w => w.Remove(It.IsAny<WaitlistEntry>()), Times.Never);
    }

    [Fact]
    public async Task Leave_Missing_Fails()
    {
        var result = await CreateService().LeaveAsync(Client(1).Id, Guid.NewGuid());

        Assert.Equal("Waitlist.NotFound", result.Error.Code);
    }

    // ── התפנה מקום: התאמה ───────────────────────────────────────────────────

    [Fact]
    public async Task Notify_FreeTimeForDuration_SendsEmailAndRecordsTimes()
    {
        var client = Client(1);
        var entry = Entry(client, 30);
        _dayEntries = [entry];
        _dayShifts = [Shift(9, 12)];

        var sent = await CreateService().NotifyDayAsync(Day);

        Assert.Equal(1, sent);
        Assert.Single(_sent);
        Assert.Equal(client.Email, _sent[0].To);
        Assert.Equal(1, entry.EmailsSent);
        Assert.Contains("09:00", entry.NotifiedTimes.Split(','));
        Assert.NotNull(entry.LastNotifiedAt);
        _waitlist.Verify(w => w.RecordNotificationAsync(entry.Id, entry.NotifiedTimes, It.IsAny<DateTime>()), Times.Once);
    }

    [Fact]
    public async Task Notify_GapTooShortForDuration_OnlyShortDurationGetsEmail()
    {
        // משמרת 9–13, תור 9:00–11:00 + באפר = פנוי 11:10–13:00 (110 דקות):
        // מספיק לתור של 30, לא מספיק לתור של 120 (צריך 130 כולל באפר)
        var shortClient = Client(1);
        var longClient = Client(2);
        _dayEntries = [Entry(longClient, 120), Entry(shortClient, 30)];
        _dayShifts = [Shift(9, 13)];
        _dayApps = [App(9, 120)];

        var sent = await CreateService().NotifyDayAsync(Day);

        Assert.Equal(1, sent);
        Assert.Equal(shortClient.Email, Assert.Single(_sent).To);
        Assert.Equal(0, _dayEntries[0].EmailsSent);
    }

    [Fact]
    public async Task Notify_OnlyOtherPartIsFree_NoEmail()
    {
        _dayEntries = [Entry(Client(1), 30, WaitlistDayPart.Evening)];
        _dayShifts = [Shift(9, 12)]; // משמרת בוקר בלבד

        var sent = await CreateService().NotifyDayAsync(Day);

        Assert.Equal(0, sent);
        Assert.Empty(_sent);
        _waitlist.Verify(w => w.RecordNotificationAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<DateTime>()), Times.Never);
    }

    [Fact]
    public async Task Notify_EveningEntry_GetsOnlyEveningTimes()
    {
        var entry = Entry(Client(1), 30, WaitlistDayPart.Evening);
        _dayEntries = [entry];
        _dayShifts = [Shift(9, 12), Shift(17, 20)];

        await CreateService().NotifyDayAsync(Day);

        Assert.Single(_sent);
        Assert.All(entry.NotifiedTimes.Split(','), t => Assert.True(TimeSpan.Parse(t) >= _settings.EveningStartTime));
    }

    [Fact]
    public async Task Notify_DayWithoutShifts_NoEmail()
    {
        _dayEntries = [Entry(Client(1), 30)];

        var sent = await CreateService().NotifyDayAsync(Day);

        Assert.Equal(0, sent);
        Assert.Empty(_sent);
    }

    [Fact]
    public async Task Notify_ClientHasAppointmentInSamePart_NoEmail()
    {
        var client = Client(1);
        _dayEntries = [Entry(client, 30)];
        _dayShifts = [Shift(9, 13)];
        _dayApps = [App(9, 30, client.Id)];

        var sent = await CreateService().NotifyDayAsync(Day);

        Assert.Equal(0, sent);
    }

    [Fact]
    public async Task Notify_ClientHasAppointmentInOtherPart_NoEmail()
    {
        // תור בבוקר מונע גם מייל על מקום בערב: ההחלטה היא לכל היום
        var client = Client(1);
        _dayEntries = [Entry(client, 30, WaitlistDayPart.Evening)];
        _dayShifts = [Shift(9, 13), Shift(17, 20)];
        _dayApps = [App(9, 30, client.Id)];

        var sent = await CreateService().NotifyDayAsync(Day);

        Assert.Equal(0, sent);
        Assert.Empty(_sent);
    }

    [Fact]
    public async Task Notify_AllMatchingClientsGetEmail()
    {
        // הראשונה שקובעת מקבלת את התור – לכן כל המתאימות מקבלות מייל באותו רגע
        _dayEntries = [Entry(Client(1), 30), Entry(Client(2), 30), Entry(Client(3), 60)];
        _dayShifts = [Shift(9, 12)];

        var sent = await CreateService().NotifyDayAsync(Day);

        Assert.Equal(3, sent);
        Assert.Equal(3, _sent.Select(s => s.To).Distinct().Count());
    }

    [Fact]
    public async Task Notify_PastDay_DoesNothing()
    {
        var sent = await CreateService().NotifyDayAsync(IsraelClock.Now.Date.AddDays(-1));

        Assert.Equal(0, sent);
        _waitlist.Verify(w => w.GetForDayWithClientsAsync(It.IsAny<DateTime>()), Times.Never);
    }

    // ── חיסכון במיילים ──────────────────────────────────────────────────────

    [Fact]
    public async Task Notify_SameTimesTwice_SecondCheckSendsNothing()
    {
        var entry = Entry(Client(1), 30);
        _dayEntries = [entry];
        _dayShifts = [Shift(9, 12)];
        var svc = CreateService();

        await svc.NotifyDayAsync(Day);
        var second = await svc.NotifyDayAsync(Day);

        Assert.Equal(0, second);
        Assert.Single(_sent);
        Assert.Equal(1, entry.EmailsSent);
    }

    [Fact]
    public async Task Notify_NewTimeOpensLater_SendsAgain()
    {
        var entry = Entry(Client(1), 30);
        _dayEntries = [entry];
        _dayShifts = [Shift(9, 13)];
        _dayApps = [App(9, 120)];
        var svc = CreateService();

        await svc.NotifyDayAsync(Day);
        Assert.DoesNotContain("09:00", entry.NotifiedTimes.Split(','));

        _dayApps = []; // התור של 9:00 בוטל – התפנתה שעה חדשה
        var second = await svc.NotifyDayAsync(Day);

        Assert.Equal(1, second);
        Assert.Equal(2, _sent.Count);
        Assert.Equal(2, entry.EmailsSent);
        Assert.Contains("09:00", entry.NotifiedTimes.Split(','));
    }

    [Fact]
    public async Task Notify_GapOnlyShrank_NoNewEmail()
    {
        // נשלח מייל על 9:00–12:00; אחר כך מישהי קבעה 9:00–9:20, והמקום התחיל לזוז ל-9:30.
        // השעות החדשות כולן בתוך הזמן שכבר נשלח – אין מקום חדש
        var entry = Entry(Client(1), 30);
        _dayEntries = [entry];
        _dayShifts = [Shift(9, 12)];
        var svc = CreateService();
        await svc.NotifyDayAsync(Day);

        _dayApps = [App(9, 20)];
        var second = await svc.NotifyDayAsync(Day);

        Assert.Equal(0, second);
        Assert.Single(_sent);
    }

    [Fact]
    public async Task Notify_MaxEmailsReached_NoEmail()
    {
        var entry = Entry(Client(1), 30);
        entry.EmailsSent = WaitlistEntry.MaxEmails;
        _dayEntries = [entry];
        _dayShifts = [Shift(9, 12)];

        var sent = await CreateService().NotifyDayAsync(Day);

        Assert.Equal(0, sent);
        Assert.Empty(_sent);
    }

    [Fact]
    public async Task Notify_EmailFails_NotCountedAndOthersStillSent()
    {
        var failing = Entry(Client(1), 30);
        var ok = Entry(Client(2), 30);
        _dayEntries = [failing, ok];
        _dayShifts = [Shift(9, 12)];
        _email.Setup(e => e.SendEmailAsync("c1@test.com", It.IsAny<string>(), It.IsAny<string>()))
              .ThrowsAsync(new Exception("SMTP down"));

        var sent = await CreateService().NotifyDayAsync(Day);

        Assert.Equal(1, sent);
        Assert.Equal(0, failing.EmailsSent);
        Assert.Equal(string.Empty, failing.NotifiedTimes);
        Assert.Equal(1, ok.EmailsSent);
    }

    [Fact]
    public async Task Notify_EntryRemovedDuringCheck_OthersStillRecorded()
    {
        // הראשונה הסירה את עצמה בזמן הבדיקה: העדכון שלה לא מצא שורה, והשנייה עדיין נרשמת
        var removed = Entry(Client(1), 30);
        var ok = Entry(Client(2), 30);
        _dayEntries = [removed, ok];
        _dayShifts = [Shift(9, 12)];
        _waitlist.Setup(w => w.RecordNotificationAsync(removed.Id, It.IsAny<string>(), It.IsAny<DateTime>())).ReturnsAsync(false);

        var sent = await CreateService().NotifyDayAsync(Day);

        Assert.Equal(2, sent);
        _waitlist.Verify(w => w.RecordNotificationAsync(ok.Id, It.IsAny<string>(), It.IsAny<DateTime>()), Times.Once);
    }

    [Fact]
    public async Task Notify_ParallelChecksForSameDay_SendOnce()
    {
        // שתי משימות לאותו יום במקביל (משמרת בוקר וערב מהתבנית): הנעילה מונעת מייל כפול
        var entry = Entry(Client(1), 30);
        _dayEntries = [entry];
        _dayShifts = [Shift(9, 12)];
        var svc = CreateService();

        var results = await Task.WhenAll(svc.NotifyDayAsync(Day), svc.NotifyDayAsync(Day));

        Assert.Equal(1, results.Sum());
        Assert.Single(_sent);
    }

    // ── תבנית המייל ─────────────────────────────────────────────────────────

    [Fact]
    public void Email_ListsTimesAndEncodesName()
    {
        var times = new List<DateTime> { Day.AddHours(9), Day.AddHours(10).AddMinutes(30) };

        var mail = EmailTemplates.WaitlistSlotsOpened("<b>רחל</b>", Day, false, times, 30, "קליניקה", "https://site.test", Languages.Hebrew);

        Assert.Contains("09:00", mail.Body);
        Assert.Contains("10:30", mail.Body);
        Assert.Contains("&lt;b&gt;רחל&lt;/b&gt;", mail.Body);
        Assert.Contains("בוקר", mail.Subject);
        Assert.Contains("https://site.test", mail.Body);
    }

    [Fact]
    public void Email_HebrewSubject_HasHebrewAndGregorianDate()
    {
        var day = new DateTime(2027, 1, 4, 0, 0, 0, DateTimeKind.Utc); // כ"ה בטבת
        var mail = EmailTemplates.WaitlistSlotsOpened("רחל", day, false, [day.AddHours(9)], 30, "קליניקה", null, Languages.Hebrew);

        Assert.Contains("בטבת", mail.Subject);
        Assert.Contains("(04/01)", mail.Subject);
    }

    [Fact]
    public void Email_ManyTimes_ShowsOnlyFirstAndCountsTheRest()
    {
        var times = Enumerable.Range(0, EmailTemplates.WaitlistMaxTimesShown + 3)
            .Select(i => Day.AddHours(9).AddMinutes(15 * i))
            .ToList();

        var mail = EmailTemplates.WaitlistSlotsOpened("Rachel", Day, true, times, 30, "Clinic", null, Languages.English);

        Assert.Contains("and 3 more", mail.Body);
        Assert.Contains("Evening", mail.Subject);
        Assert.DoesNotContain(times[^1].ToString("HH:mm"), mail.Body);
    }
}
