// =====================================
// קובץ: SwapOfferServiceTests.cs
// שכבה: Tests → Services
// תפקיד: בדיקות יחידה ל-SwapOfferService - קבלת הצעות החלפה.
//         מוודא שתור שבוטל לא עובר ללקוחה אחרת, ושהמנהלת מעבירה תור רק ללקוחה אחרת.
// =====================================

using AppointmentManager.Application.Interfaces;
using AppointmentManager.Application.Services;
using AppointmentManager.Domain;
using AppointmentManager.Domain.Common;
using AppointmentManager.Domain.Entities;
using AppointmentManager.Domain.Interfaces;
using Microsoft.Extensions.Logging;
using Moq;

namespace AppointmentManager.Tests.Services;

public class SwapOfferServiceTests
{
    private readonly Mock<IUnitOfWork> _uowMock = new();
    private readonly Mock<ISwapOfferRepository> _swapMock = new();
    private readonly Mock<IAppointmentRepository> _appRepoMock = new();
    private readonly Mock<IUserRepository> _usersMock = new();
    private readonly Mock<ISettingsRepository> _settingsMock = new();
    private readonly Mock<IWaitlistRepository> _waitlistMock = new();
    private readonly SwapOfferService _svc;

    public SwapOfferServiceTests()
    {
        _uowMock.Setup(u => u.SwapOffers).Returns(_swapMock.Object);
        _uowMock.Setup(u => u.Appointments).Returns(_appRepoMock.Object);
        _uowMock.Setup(u => u.Users).Returns(_usersMock.Object);
        _uowMock.Setup(u => u.Settings).Returns(_settingsMock.Object);
        _uowMock.Setup(u => u.Waitlist).Returns(_waitlistMock.Object);

        _svc = new SwapOfferService(
            _uowMock.Object,
            new Mock<IEmailService>().Object,
            new Mock<ILogger<SwapOfferService>>().Object);
    }

    /// <summary>תור בעוד 5 שעות (שעון ישראל, כמו שעות התורים) והצעה פעילה עליו.</summary>
    private (SwapOffer Offer, Appointment Appointment) ArrangeOffer(AppointmentStatus status, Guid ownerId)
    {
        var appointment = new Appointment
        {
            Id = Guid.NewGuid(),
            ClientId = ownerId,
            StartTime = IsraelClock.Now.AddHours(5),
            DurationMinutes = 30,
            Status = status
        };
        var offer = new SwapOffer
        {
            AppointmentId = appointment.Id,
            OfferedByClientId = ownerId,
            Status = SwapOfferStatus.Active
        };
        _swapMock.Setup(r => r.GetByIdAsync(offer.Id)).ReturnsAsync(offer);
        _appRepoMock.Setup(r => r.GetByIdAsync(appointment.Id)).ReturnsAsync(appointment);
        return (offer, appointment);
    }

    [Fact]
    public async Task AcceptOfferAsync_AppointmentCancelled_FailsAndKeepsOwner()
    {
        var ownerId = Guid.NewGuid();
        var (offer, appointment) = ArrangeOffer(AppointmentStatus.Cancelled, ownerId);

        var result = await _svc.AcceptOfferAsync(offer.Id, Guid.NewGuid());

        Assert.False(result.IsSuccess);
        Assert.Equal("SwapOffer.AppointmentCancelled", result.Error.Code);
        Assert.Equal(ownerId, appointment.ClientId);
        _uowMock.Verify(u => u.SaveChangesAsync(), Times.Never);
    }

    [Fact]
    public async Task AcceptOfferAsync_ScheduledAppointment_TransfersOwnership()
    {
        var acceptorId = Guid.NewGuid();
        var (offer, appointment) = ArrangeOffer(AppointmentStatus.Scheduled, Guid.NewGuid());

        var result = await _svc.AcceptOfferAsync(offer.Id, acceptorId);

        Assert.True(result.IsSuccess);
        Assert.Equal(acceptorId, appointment.ClientId);
        Assert.Equal(SwapOfferStatus.Accepted, offer.Status);

        // קיבלה תור ביום הזה: הרישומים שלה לרשימת ההמתנה של היום נמחקים
        _waitlistMock.Verify(w => w.RemoveForClientDayAsync(acceptorId, appointment.StartTime.Date), Times.Once);
    }

    [Fact]
    public async Task AcceptOfferAsync_Cancelled_DoesNotTouchWaitlist()
    {
        var (offer, _) = ArrangeOffer(AppointmentStatus.Cancelled, Guid.NewGuid());

        await _svc.AcceptOfferAsync(offer.Id, Guid.NewGuid());

        _waitlistMock.Verify(w => w.RemoveForClientDayAsync(It.IsAny<Guid>(), It.IsAny<DateTime>()), Times.Never);
    }

    [Fact]
    public async Task AdminAcceptOfferAsync_AppointmentCancelled_Fails()
    {
        var targetId = Guid.NewGuid();
        _usersMock.Setup(r => r.GetByIdAsync(targetId)).ReturnsAsync(new User { Id = targetId, Role = UserRole.Client });
        var (offer, _) = ArrangeOffer(AppointmentStatus.Cancelled, Guid.NewGuid());

        var result = await _svc.AdminAcceptOfferAsync(offer.Id, targetId);

        Assert.False(result.IsSuccess);
        Assert.Equal("SwapOffer.AppointmentCancelled", result.Error.Code);
    }

    [Fact]
    public async Task AdminAcceptOfferAsync_TargetIsCurrentOwner_Fails()
    {
        var ownerId = Guid.NewGuid();
        _usersMock.Setup(r => r.GetByIdAsync(ownerId)).ReturnsAsync(new User { Id = ownerId, Role = UserRole.Client });
        var (offer, _) = ArrangeOffer(AppointmentStatus.Scheduled, ownerId);

        var result = await _svc.AdminAcceptOfferAsync(offer.Id, ownerId);

        Assert.False(result.IsSuccess);
        Assert.Equal("SwapOffer.SameClient", result.Error.Code);
    }

    [Fact]
    public async Task AdminAcceptOfferAsync_TargetIsAdmin_Fails()
    {
        var adminId = Guid.NewGuid();
        _usersMock.Setup(r => r.GetByIdAsync(adminId)).ReturnsAsync(new User { Id = adminId, Role = UserRole.Admin });
        var (offer, _) = ArrangeOffer(AppointmentStatus.Scheduled, Guid.NewGuid());

        var result = await _svc.AdminAcceptOfferAsync(offer.Id, adminId);

        Assert.False(result.IsSuccess);
        Assert.Equal("SwapOffer.InvalidTargetClient", result.Error.Code);
    }
}
