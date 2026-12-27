// =====================================
// קובץ: UserServiceLanguageTests.cs
// שכבה: Tests → Services
// תפקיד: בדיקות לשמירת השפה המועדפת ב-UserService (GetLanguageAsync / SetLanguageAsync).
// =====================================

using AppointmentManager.Application.Services;
using AppointmentManager.Domain;
using AppointmentManager.Domain.Entities;
using AppointmentManager.Domain.Interfaces;
using AutoMapper;
using Moq;

namespace AppointmentManager.Tests.Services;

public class UserServiceLanguageTests
{
    private readonly Mock<IUnitOfWork> _uowMock = new();
    private readonly Mock<IUserRepository> _usersMock = new();
    private readonly UserService _svc;
    private readonly User _user = new() { FullName = "Dana", Email = "d@test.com", Role = UserRole.Client };

    public UserServiceLanguageTests()
    {
        _uowMock.Setup(u => u.Users).Returns(_usersMock.Object);
        _usersMock.Setup(r => r.GetByIdAsync(_user.Id)).ReturnsAsync(_user);
        _svc = new UserService(_uowMock.Object, Mock.Of<IMapper>());
    }

    [Fact]
    public async Task SetLanguageAsync_Supported_SavesLanguage()
    {
        var result = await _svc.SetLanguageAsync(_user.Id, "en");

        Assert.True(result.IsSuccess);
        Assert.Equal("en", _user.PreferredLanguage);
        _uowMock.Verify(u => u.SaveChangesAsync(), Times.Once);
    }

    [Fact]
    public async Task SetLanguageAsync_SameLanguage_DoesNotSave()
    {
        var result = await _svc.SetLanguageAsync(_user.Id, "he");

        Assert.True(result.IsSuccess);
        _uowMock.Verify(u => u.SaveChangesAsync(), Times.Never);
    }

    [Fact]
    public async Task SetLanguageAsync_Unsupported_ReturnsValidationError()
    {
        var result = await _svc.SetLanguageAsync(_user.Id, "fr");

        Assert.False(result.IsSuccess);
        Assert.Equal("User.InvalidLanguage", result.Error.Code);
        Assert.Equal("he", _user.PreferredLanguage);
    }

    [Fact]
    public async Task SetLanguageAsync_UnknownUser_ReturnsNotFound()
    {
        var result = await _svc.SetLanguageAsync(Guid.NewGuid(), "en");

        Assert.False(result.IsSuccess);
        Assert.Equal("Auth.UserNotFound", result.Error.Code);
    }

    [Fact]
    public async Task GetLanguageAsync_UnknownUser_ReturnsHebrew()
    {
        Assert.Equal("he", await _svc.GetLanguageAsync(Guid.NewGuid()));
    }
}
