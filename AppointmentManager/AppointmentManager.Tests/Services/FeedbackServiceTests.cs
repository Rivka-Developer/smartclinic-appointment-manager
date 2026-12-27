// =====================================
// קובץ: FeedbackServiceTests.cs
// שכבה: Tests → Services
// תפקיד: בדיקות לשליחת פניות מפס "האתר בהרצה" (FeedbackService).
// =====================================

using AppointmentManager.Application.DTOs;
using AppointmentManager.Application.Interfaces;
using AppointmentManager.Application.Services;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;

namespace AppointmentManager.Tests.Services;

public class FeedbackServiceTests
{
    private const string Support = "support@test.com";
    private readonly Mock<IEmailService> _emailMock = new();

    private FeedbackService CreateService(string? supportEmail = Support)
    {
        var config = new Mock<IConfiguration>();
        config.Setup(c => c["Support:Email"]).Returns(supportEmail);
        return new FeedbackService(_emailMock.Object, config.Object, NullLogger<FeedbackService>.Instance);
    }

    private static FeedbackRequest Valid() => new() { Type = "Bug", Message = "הכפתור לא עובד", PageUrl = "https://x/client/home" };

    [Fact]
    public async Task Guest_WithoutEmail_SendsWithoutReplyTo()
    {
        var result = await CreateService().SendAsync(Valid(), null, "UA");

        Assert.True(result.IsSuccess);
        _emailMock.Verify(e => e.SendEmailAsync(Support, It.IsAny<string>(), It.IsAny<string>()), Times.Once);
    }

    [Fact]
    public async Task LoggedIn_UsesAccountEmailAsReplyTo()
    {
        var sender = new FeedbackSender("דנה", "dana@test.com", "Client");

        var result = await CreateService().SendAsync(Valid(), sender, "UA");

        Assert.True(result.IsSuccess);
        _emailMock.Verify(e => e.SendEmailAsync(Support, It.Is<string>(s => s.Contains("דנה")),
            It.IsAny<string>(), "dana@test.com"), Times.Once);
    }

    [Fact]
    public async Task MessageIsHtmlEncoded()
    {
        var req = Valid();
        req.Message = "<script>alert(1)</script>";

        await CreateService().SendAsync(req, null, null);

        _emailMock.Verify(e => e.SendEmailAsync(Support, It.IsAny<string>(),
            It.Is<string>(b => !b.Contains("<script>") && b.Contains("&lt;script&gt;"))), Times.Once);
    }

    [Theory]
    [InlineData("Other", "msg", "Feedback.InvalidType")]
    [InlineData("Bug", "   ", "Feedback.EmptyMessage")]
    public async Task InvalidInput_ReturnsValidationError(string type, string message, string code)
    {
        var result = await CreateService().SendAsync(new FeedbackRequest { Type = type, Message = message }, null, null);

        Assert.False(result.IsSuccess);
        Assert.Equal(code, result.Error.Code);
        _emailMock.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task TooLong_ReturnsTooLongWithMax()
    {
        var req = Valid();
        req.Message = new string('א', FeedbackService.MaxMessageLength + 1);

        var result = await CreateService().SendAsync(req, null, null);

        Assert.Equal("Feedback.TooLong", result.Error.Code);
        Assert.Equal(FeedbackService.MaxMessageLength, result.Error.Params!["max"]);
    }

    [Fact]
    public async Task GuestInvalidEmail_ReturnsInvalidEmail()
    {
        var req = Valid();
        req.ContactEmail = "not-an-email";

        var result = await CreateService().SendAsync(req, null, null);

        Assert.Equal("Feedback.InvalidEmail", result.Error.Code);
    }

    [Fact]
    public async Task Honeypot_ReturnsSuccessWithoutSending()
    {
        var req = Valid();
        req.Website = "http://spam";

        var result = await CreateService().SendAsync(req, null, null);

        Assert.True(result.IsSuccess);
        _emailMock.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task SmtpFailure_ReturnsSendFailed()
    {
        _emailMock.Setup(e => e.SendEmailAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>()))
                  .ThrowsAsync(new InvalidOperationException("smtp down"));

        var result = await CreateService().SendAsync(Valid(), null, null);

        Assert.Equal("Feedback.SendFailed", result.Error.Code);
    }

    [Fact]
    public async Task MissingSupportEmail_ReturnsSendFailed()
    {
        var result = await CreateService(supportEmail: null).SendAsync(Valid(), null, null);

        Assert.Equal("Feedback.SendFailed", result.Error.Code);
        _emailMock.VerifyNoOtherCalls();
    }
}
