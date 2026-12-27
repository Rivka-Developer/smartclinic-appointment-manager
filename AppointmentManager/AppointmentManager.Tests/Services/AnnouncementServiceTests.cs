// =====================================
// קובץ: AnnouncementServiceTests.cs
// שכבה: Tests → Services
// תפקיד: בדיקות להודעות הכלליות (AnnouncementService): פרסום, ולידציה,
//         שליחה במייל במנות, המשך אחרי הפסקה ומטמון ההודעות הפעילות.
// =====================================

using AppointmentManager.Application.DTOs;
using AppointmentManager.Application.Interfaces;
using AppointmentManager.Application.Services;
using AppointmentManager.Domain;
using AppointmentManager.Domain.Common;
using AppointmentManager.Domain.Entities;
using AppointmentManager.Domain.Interfaces;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;

namespace AppointmentManager.Tests.Services;

public class AnnouncementServiceTests
{
    private readonly Mock<IUnitOfWork> _uow = new();
    private readonly Mock<IAnnouncementRepository> _repo = new();
    private readonly Mock<IUserRepository> _users = new();
    private readonly Mock<ISettingsRepository> _settings = new();
    private readonly Mock<IEmailService> _email = new();
    private readonly Mock<IAnnouncementEmailQueue> _queue = new();
    private readonly MemoryCache _cache = new(new MemoryCacheOptions());

    private static DateOnly Today => DateOnly.FromDateTime(IsraelClock.Now);

    public AnnouncementServiceTests()
    {
        _uow.Setup(u => u.Announcements).Returns(_repo.Object);
        _uow.Setup(u => u.Users).Returns(_users.Object);
        _uow.Setup(u => u.Settings).Returns(_settings.Object);
        _settings.Setup(s => s.GetSettingsAsync()).ReturnsAsync(new SystemSettings { BusinessName = "קליניקה" });
        _users.Setup(u => u.CountEmailRecipientsAsync()).ReturnsAsync(3);
    }

    private AnnouncementService CreateService()
    {
        var config = new Mock<IConfiguration>();
        config.Setup(c => c["Announcements:EmailDelayMs"]).Returns("0"); // בלי השהיה בבדיקות
        config.Setup(c => c["AllowedOrigins:0"]).Returns("https://site.test");
        return new AnnouncementService(_uow.Object, _email.Object, _queue.Object, _cache, config.Object,
            NullLogger<AnnouncementService>.Instance);
    }

    private static User Client(int n) => new()
    {
        Id = new Guid($"00000000-0000-0000-0000-{n:D12}"),
        FullName = $"לקוחה {n}",
        Email = $"c{n}@test.com",
        Role = UserRole.Client
    };

    // ── פרסום ───────────────────────────────────────────────────────────────

    [Fact]
    public async Task Create_SiteOnly_DoesNotSendEmail()
    {
        var result = await CreateService().CreateAsync(new CreateAnnouncementRequest { Title = "סגור בחול המועד", Body = "נתראה אחרי החג" });

        Assert.True(result.IsSuccess);
        Assert.Equal("None", result.Value.EmailStatus);
        Assert.False(result.Value.IsUrgent);
        _queue.Verify(q => q.Enqueue(It.IsAny<Guid>()), Times.Never);
        _uow.Verify(u => u.SaveChangesAsync(), Times.Once);
    }

    [Fact]
    public async Task Create_Urgent_StartsSendingAndEnqueues()
    {
        var result = await CreateService().CreateAsync(new CreateAnnouncementRequest { Title = "דחוף", Body = "סגור מחר", IsUrgent = true });

        Assert.True(result.IsSuccess);
        Assert.Equal("Sending", result.Value.EmailStatus);
        Assert.Equal(3, result.Value.EmailRecipients);
        _queue.Verify(q => q.Enqueue(result.Value.Id), Times.Once);
    }

    [Theory]
    [InlineData("", "תוכן", "Announcement.TitleRequired")]
    [InlineData("כותרת", "   ", "Announcement.BodyRequired")]
    public async Task Create_MissingFields_Fails(string title, string body, string code)
    {
        var result = await CreateService().CreateAsync(new CreateAnnouncementRequest { Title = title, Body = body });

        Assert.False(result.IsSuccess);
        Assert.Equal(code, result.Error.Code);
        _uow.Verify(u => u.SaveChangesAsync(), Times.Never);
    }

    [Fact]
    public async Task Create_TooLongBody_Fails()
    {
        var result = await CreateService().CreateAsync(new CreateAnnouncementRequest
        {
            Title = "כותרת",
            Body = new string('א', AnnouncementErrors.BodyMaxLength + 1)
        });

        Assert.Equal("Announcement.BodyTooLong", result.Error.Code);
    }

    [Fact]
    public async Task Create_ExpiryInPast_Fails()
    {
        var result = await CreateService().CreateAsync(new CreateAnnouncementRequest
        {
            Title = "כותרת", Body = "תוכן", ExpiresOn = Today.AddDays(-1)
        });

        Assert.Equal("Announcement.ExpiryInPast", result.Error.Code);
    }

    [Fact]
    public async Task Update_KeepsPastExpiry_WhenNotChanged()
    {
        var existing = new Announcement { Title = "ישן", Body = "ישן", ExpiresOn = Today.AddDays(-3) };
        _repo.Setup(r => r.GetByIdAsync(existing.Id)).ReturnsAsync(existing);

        var result = await CreateService().UpdateAsync(existing.Id,
            new UpdateAnnouncementRequest { Title = "מתוקן", Body = "מתוקן", ExpiresOn = existing.ExpiresOn });

        Assert.True(result.IsSuccess);
        Assert.Equal("מתוקן", existing.Title);
        Assert.NotNull(existing.UpdatedAt);
    }

    // ── שליחה במייל של הודעה קיימת ──────────────────────────────────────────

    [Fact]
    public async Task SendEmail_SiteOnly_BecomesUrgentAndEnqueues()
    {
        var existing = new Announcement { Title = "כותרת", Body = "תוכן" };
        _repo.Setup(r => r.GetByIdAsync(existing.Id)).ReturnsAsync(existing);

        var result = await CreateService().SendEmailAsync(existing.Id);

        Assert.True(result.IsSuccess);
        Assert.True(existing.IsUrgent);
        Assert.Equal(AnnouncementEmailStatus.Sending, existing.EmailStatus);
        _queue.Verify(q => q.Enqueue(existing.Id), Times.Once);
    }

    [Fact]
    public async Task SendEmail_AlreadyEmailed_Conflict()
    {
        var existing = new Announcement { Title = "כותרת", Body = "תוכן", EmailStatus = AnnouncementEmailStatus.Sent };
        _repo.Setup(r => r.GetByIdAsync(existing.Id)).ReturnsAsync(existing);

        var result = await CreateService().SendEmailAsync(existing.Id);

        Assert.Equal("Announcement.AlreadyEmailed", result.Error.Code);
        _queue.Verify(q => q.Enqueue(It.IsAny<Guid>()), Times.Never);
    }

    [Fact]
    public async Task SendEmail_Expired_Fails()
    {
        var existing = new Announcement { Title = "כותרת", Body = "תוכן", ExpiresOn = Today.AddDays(-1) };
        _repo.Setup(r => r.GetByIdAsync(existing.Id)).ReturnsAsync(existing);

        var result = await CreateService().SendEmailAsync(existing.Id);

        Assert.Equal("Announcement.Expired", result.Error.Code);
    }

    // ── משימת השליחה ────────────────────────────────────────────────────────

    /// <summary>מדמה את רשימת הנמענות: מחזיר מנות לפי הסמן, כמו השאילתה האמיתית.</summary>
    private void SetupRecipients(List<User> all)
    {
        _users.Setup(u => u.GetEmailRecipientsBatchAsync(It.IsAny<Guid?>(), It.IsAny<int>()))
            .ReturnsAsync((Guid? after, int take) => all
                .Where(u => after == null || u.Id.CompareTo(after.Value) > 0)
                .OrderBy(u => u.Id).Take(take).ToList());
    }

    [Fact]
    public async Task Deliver_SendsToEveryone_InBatches_AndMarksSent()
    {
        var clients = Enumerable.Range(1, AnnouncementService.BatchSize + 5).Select(Client).ToList();
        SetupRecipients(clients);
        var a = new Announcement { Title = "דחוף", Body = "תוכן", IsUrgent = true, EmailStatus = AnnouncementEmailStatus.Sending };
        _repo.Setup(r => r.GetByIdAsync(a.Id)).ReturnsAsync(a);

        await CreateService().DeliverEmailsAsync(a.Id);

        _email.Verify(e => e.SendEmailAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>()), Times.Exactly(clients.Count));
        Assert.Equal(AnnouncementEmailStatus.Sent, a.EmailStatus);
        Assert.Equal(clients.Count, a.EmailSentCount);
        Assert.Equal(clients.Count, a.EmailRecipients);
        Assert.Equal(clients[^1].Id, a.EmailCursor);
        Assert.NotNull(a.EmailCompletedAt);
        // שמירת התקדמות אחרי כל אחת משתי המנות + שמירה סופית
        _uow.Verify(u => u.SaveChangesAsync(), Times.Exactly(3));
    }

    [Fact]
    public async Task Deliver_OneFailure_IsCountedAndOthersStillSent()
    {
        var clients = Enumerable.Range(1, 3).Select(Client).ToList();
        SetupRecipients(clients);
        _email.Setup(e => e.SendEmailAsync("c2@test.com", It.IsAny<string>(), It.IsAny<string>()))
            .ThrowsAsync(new InvalidOperationException("SMTP"));
        var a = new Announcement { Title = "דחוף", Body = "תוכן", EmailStatus = AnnouncementEmailStatus.Sending };
        _repo.Setup(r => r.GetByIdAsync(a.Id)).ReturnsAsync(a);

        await CreateService().DeliverEmailsAsync(a.Id);

        Assert.Equal(2, a.EmailSentCount);
        Assert.Equal(1, a.EmailFailedCount);
        Assert.Equal(AnnouncementEmailStatus.Sent, a.EmailStatus);
    }

    [Fact]
    public async Task Deliver_ResumesFromCursor_WithoutResending()
    {
        var clients = Enumerable.Range(1, 4).Select(Client).ToList();
        SetupRecipients(clients);
        var a = new Announcement
        {
            Title = "דחוף", Body = "תוכן", EmailStatus = AnnouncementEmailStatus.Sending,
            EmailCursor = clients[1].Id, EmailSentCount = 2
        };
        _repo.Setup(r => r.GetByIdAsync(a.Id)).ReturnsAsync(a);

        await CreateService().DeliverEmailsAsync(a.Id);

        _email.Verify(e => e.SendEmailAsync("c1@test.com", It.IsAny<string>(), It.IsAny<string>()), Times.Never);
        _email.Verify(e => e.SendEmailAsync("c2@test.com", It.IsAny<string>(), It.IsAny<string>()), Times.Never);
        _email.Verify(e => e.SendEmailAsync("c3@test.com", It.IsAny<string>(), It.IsAny<string>()), Times.Once);
        _email.Verify(e => e.SendEmailAsync("c4@test.com", It.IsAny<string>(), It.IsAny<string>()), Times.Once);
        Assert.Equal(4, a.EmailSentCount);
    }

    [Fact]
    public async Task Deliver_DeletedMidway_StopsWithoutThrowing()
    {
        var clients = Enumerable.Range(1, AnnouncementService.BatchSize * 2).Select(Client).ToList();
        SetupRecipients(clients);
        _uow.Setup(u => u.SaveChangesAsync()).ThrowsAsync(new ConcurrencyConflictException("deleted"));
        var a = new Announcement { Title = "דחוף", Body = "תוכן", EmailStatus = AnnouncementEmailStatus.Sending };
        _repo.Setup(r => r.GetByIdAsync(a.Id)).ReturnsAsync(a);

        await CreateService().DeliverEmailsAsync(a.Id);

        // רק המנה הראשונה נשלחה – אחרי שהשמירה נכשלה השליחה נעצרה
        _email.Verify(e => e.SendEmailAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>()),
            Times.Exactly(AnnouncementService.BatchSize));
    }

    [Fact]
    public async Task Deliver_NotSending_DoesNothing()
    {
        var a = new Announcement { Title = "רגילה", Body = "תוכן", EmailStatus = AnnouncementEmailStatus.None };
        _repo.Setup(r => r.GetByIdAsync(a.Id)).ReturnsAsync(a);

        await CreateService().DeliverEmailsAsync(a.Id);

        _email.Verify(e => e.SendEmailAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>()), Times.Never);
    }

    [Fact]
    public async Task Deliver_BodyIsHtmlEncoded_AndLinksToSite()
    {
        SetupRecipients([Client(1)]);
        var a = new Announcement { Title = "<b>כותרת</b>", Body = "<script>x</script>\nשורה 2", EmailStatus = AnnouncementEmailStatus.Sending };
        _repo.Setup(r => r.GetByIdAsync(a.Id)).ReturnsAsync(a);

        await CreateService().DeliverEmailsAsync(a.Id);

        _email.Verify(e => e.SendEmailAsync("c1@test.com", It.IsAny<string>(), It.Is<string>(b =>
            !b.Contains("<script>") && b.Contains("&lt;script&gt;") && b.Contains("<br>") &&
            !b.Contains("<b>כותרת</b>") && b.Contains("https://site.test"))), Times.Once);
    }

    [Fact]
    public async Task Resume_EnqueuesEverySendingAnnouncement()
    {
        var ids = new List<Guid> { Guid.NewGuid(), Guid.NewGuid() };
        _repo.Setup(r => r.GetSendingIdsAsync()).ReturnsAsync(ids);

        await CreateService().ResumePendingEmailsAsync();

        _queue.Verify(q => q.Enqueue(ids[0]), Times.Once);
        _queue.Verify(q => q.Enqueue(ids[1]), Times.Once);
    }

    // ── מטמון ההודעות הפעילות ───────────────────────────────────────────────

    [Fact]
    public async Task GetActive_IsCached_UntilAChange()
    {
        _repo.Setup(r => r.GetActiveAsync(It.IsAny<DateOnly>())).ReturnsAsync([new Announcement { Title = "א", Body = "ב" }]);
        var service = CreateService();

        await service.GetActiveAsync();
        await service.GetActiveAsync();
        _repo.Verify(r => r.GetActiveAsync(It.IsAny<DateOnly>()), Times.Once);

        await service.CreateAsync(new CreateAnnouncementRequest { Title = "חדשה", Body = "תוכן" });
        await service.GetActiveAsync();
        _repo.Verify(r => r.GetActiveAsync(It.IsAny<DateOnly>()), Times.Exactly(2));
    }
}
