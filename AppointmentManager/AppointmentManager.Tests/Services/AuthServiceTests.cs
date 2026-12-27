// =====================================
// קובץ: AuthServiceTests.cs
// שכבה: Tests → Services
// תפקיד: בדיקות יחידה (Unit Tests) לשירות האימות (AuthService).
//         "בדיקת יחידה" = בדיקת פונקציה אחת בבידוד מוחלט.
//         Moq = ספריה ליצירת "מוקים" (Mocks) - חיקויים של תלויות.
//         במקום בסיס נתונים אמיתי, משתמשים ב-_uowMock שמחזיר ערכים מוגדרים מראש.
//         [Fact] = מסמן מתודה כבדיקה שה-test runner (xUnit) יריץ.
// =====================================

using AppointmentManager.Application.DTOs.Auth;
using AppointmentManager.Application.Services;
using AppointmentManager.Domain;
using AppointmentManager.Domain.Common;
using AppointmentManager.Domain.Entities;
using AppointmentManager.Domain.Interfaces;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Moq;
using BC = BCrypt.Net.BCrypt; // לצורך יצירת Hash בדיקות

namespace AppointmentManager.Tests.Services;

/// <summary>
/// מחלקת בדיקות ל-AuthService.
/// כל בדיקה מאמתת תרחיש אחד ספציפי.
/// </summary>
public class AuthServiceTests
{
    // _uowMock = Mock של IUnitOfWork - מחקה בסיס נתונים ללא SQL אמיתי
    private readonly Mock<IUnitOfWork> _uowMock = new();

    // _usersMock = Mock של IUserRepository
    private readonly Mock<IUserRepository> _usersMock = new();

    // _svc = השירות הנבדק (System Under Test)
    private readonly AuthService _svc;

    /// <summary>
    /// קונסטרקטור - מופעל לפני כל בדיקה.
    /// מגדיר את ה-Mocks ויוצר מופע של AuthService.
    /// </summary>
    public AuthServiceTests()
    {
        // הגדרה: כאשר קוראים ל-uow.Users - החזר את _usersMock
        _uowMock.Setup(u => u.Users).Returns(_usersMock.Object);

        // Mock של IConfiguration להגדרות JWT
        var configMock = new Mock<IConfiguration>();
        configMock.Setup(c => c["Jwt:Key"]).Returns("TestOnly_SuperSecretKey_AtLeast32Chars!"); // מפתח לבדיקות
        configMock.Setup(c => c["Jwt:Issuer"]).Returns("TestIssuer");
        configMock.Setup(c => c["Jwt:Audience"]).Returns("TestAudience");

        // יצירת השירות הנבדק עם ה-Mocks
        _svc = new AuthService(_uowMock.Object, configMock.Object, Mock.Of<ILogger<AuthService>>());
    }

    // ─── בדיקות RegisterAsync ─────────────────────────────────────────────────

    /// <summary>
    /// יוצר רשומת ManagedClient - לקוחה שהמנהלת הזינה מראש (שם + טלפון).
    /// </summary>
    private static User ManagedClient(string phone) => new()
    {
        FullName = "Admin Entered Name",
        PhoneNumber = phone,
        Email = "managed_x@internal.local",
        PasswordHash = BC.HashPassword("random"),
        Role = UserRole.ManagedClient
    };

    /// <summary>
    /// בדיקה: הרשמה עם מספר שהמנהלת הזינה - מצליחה, משדרגת את הרשומה הקיימת ל-Client ומחזירה Token.
    /// </summary>
    [Fact]
    public async Task RegisterAsync_ApprovedPhone_UpgradesManagedClientAndReturnsToken()
    {
        var managed = ManagedClient("0501234567");
        var originalId = managed.Id;
        _usersMock.Setup(r => r.FindByPhoneAsync("0501234567")).ReturnsAsync(managed);
        _usersMock.Setup(r => r.GetByEmailAsync("new@test.com")).ReturnsAsync((User?)null);
        _uowMock.Setup(u => u.SaveChangesAsync()).Returns(Task.CompletedTask);

        var result = await _svc.RegisterAsync(new RegisterRequest("Test User", "new@test.com", "0501234567", "password123"));

        Assert.True(result.IsSuccess);
        Assert.NotEmpty(result.Value.Token);
        Assert.Equal("Test User", result.Value.FullName);
        Assert.Equal("Client", result.Value.Role);

        // הרשומה הקיימת עודכנה (אותו מזהה - התורים נשארים מקושרים), ולא נוצר משתמש חדש
        Assert.Equal(originalId, managed.Id);
        Assert.Equal(UserRole.Client, managed.Role);
        Assert.Equal("new@test.com", managed.Email);
        Assert.True(BC.Verify("password123", managed.PasswordHash));
        _usersMock.Verify(r => r.AddAsync(It.IsAny<User>()), Times.Never);
        _uowMock.Verify(u => u.SaveChangesAsync(), Times.Once);
    }

    /// <summary>
    /// בדיקה: הרשמה עם מספר שהמנהלת לא הזינה - נדחית ולא נשמר דבר.
    /// </summary>
    [Fact]
    public async Task RegisterAsync_UnknownPhone_ReturnsPhoneNotApproved()
    {
        _usersMock.Setup(r => r.FindByPhoneAsync(It.IsAny<string>())).ReturnsAsync((User?)null);

        var result = await _svc.RegisterAsync(new RegisterRequest("Test", "new@test.com", "0501234567", "password123"));

        Assert.False(result.IsSuccess);
        Assert.Equal("Auth.PhoneNotApproved", result.Error.Code);
        _usersMock.Verify(r => r.AddAsync(It.IsAny<User>()), Times.Never);
        _uowMock.Verify(u => u.SaveChangesAsync(), Times.Never);
    }

    /// <summary>
    /// בדיקה: הרשמה עם מספר שכבר שייך ל-Client רשומה - נדחית עם Conflict.
    /// </summary>
    [Fact]
    public async Task RegisterAsync_PhoneAlreadyRegistered_ReturnsConflict()
    {
        var registered = ManagedClient("0501234567");
        registered.Role = UserRole.Client;
        _usersMock.Setup(r => r.FindByPhoneAsync("0501234567")).ReturnsAsync(registered);

        var result = await _svc.RegisterAsync(new RegisterRequest("Test", "other@test.com", "0501234567", "password123"));

        Assert.False(result.IsSuccess);
        Assert.Equal("Auth.PhoneAlreadyRegistered", result.Error.Code);
        _uowMock.Verify(u => u.SaveChangesAsync(), Times.Never);
    }

    /// <summary>
    /// בדיקה: מספר מאושר אבל האימייל תפוס על ידי משתמש אחר - Conflict, והרשומה לא משתנה.
    /// </summary>
    [Fact]
    public async Task RegisterAsync_ApprovedPhoneButExistingEmail_ReturnsConflict()
    {
        var managed = ManagedClient("0501234567");
        _usersMock.Setup(r => r.FindByPhoneAsync("0501234567")).ReturnsAsync(managed);
        _usersMock.Setup(r => r.GetByEmailAsync("exists@test.com")).ReturnsAsync(new User { Email = "exists@test.com" });

        var result = await _svc.RegisterAsync(new RegisterRequest("Test", "exists@test.com", "0501234567", "password123"));

        Assert.False(result.IsSuccess);
        Assert.Equal("Auth.UserAlreadyExists", result.Error.Code);
        Assert.Equal(UserRole.ManagedClient, managed.Role);
        _uowMock.Verify(u => u.SaveChangesAsync(), Times.Never);
    }

    /// <summary>
    /// בדיקה: הרשמה מקבילה כבר שדרגה את הרשומה (Concurrency Token על Role) - מחזיר PhoneAlreadyRegistered ולא קורס.
    /// </summary>
    [Fact]
    public async Task RegisterAsync_ConcurrentRegistration_ReturnsPhoneAlreadyRegistered()
    {
        _usersMock.Setup(r => r.FindByPhoneAsync("0501234567")).ReturnsAsync(ManagedClient("0501234567"));
        _usersMock.Setup(r => r.GetByEmailAsync(It.IsAny<string>())).ReturnsAsync((User?)null);
        _uowMock.Setup(u => u.SaveChangesAsync()).ThrowsAsync(new ConcurrencyConflictException());

        var result = await _svc.RegisterAsync(new RegisterRequest("Test", "new@test.com", "0501234567", "password123"));

        Assert.False(result.IsSuccess);
        Assert.Equal("Auth.PhoneAlreadyRegistered", result.Error.Code);
    }

    /// <summary>
    /// בדיקה: האימייל נתפס במקביל (האינדקס הייחודי דחה את השמירה) - מחזיר UserAlreadyExists ולא קורס.
    /// </summary>
    [Fact]
    public async Task RegisterAsync_EmailTakenConcurrently_ReturnsUserAlreadyExists()
    {
        _usersMock.Setup(r => r.FindByPhoneAsync("0501234567")).ReturnsAsync(ManagedClient("0501234567"));
        _usersMock.Setup(r => r.GetByEmailAsync(It.IsAny<string>())).ReturnsAsync((User?)null);
        _uowMock.Setup(u => u.SaveChangesAsync())
            .ThrowsAsync(new UniqueConstraintViolationException("dup", new Exception()));

        var result = await _svc.RegisterAsync(new RegisterRequest("Test", "new@test.com", "0501234567", "password123"));

        Assert.False(result.IsSuccess);
        Assert.Equal("Auth.UserAlreadyExists", result.Error.Code);
    }

    // ─── בדיקות LoginAsync ────────────────────────────────────────────────────

    /// <summary>
    /// בדיקה: התחברות עם פרטים נכונים מחזירה Token.
    /// </summary>
    [Fact]
    public async Task LoginAsync_ValidCredentials_ReturnsToken()
    {
        // יצירת Hash אמיתי (BCrypt) כמו שהמערכת עושה בהרשמה
        var hash = BC.HashPassword("password123");
        var user = new User
        {
            FullName = "Test User",
            Email = "test@test.com",
            PasswordHash = hash, // Hash אמיתי
            Role = UserRole.Client
        };
        _usersMock.Setup(r => r.GetByEmailAsync("test@test.com")).ReturnsAsync(user);

        var result = await _svc.LoginAsync(new LoginRequest("test@test.com", "password123"));

        Assert.True(result.IsSuccess);
        Assert.NotEmpty(result.Value.Token); // Token חייב להיות ממולא
    }

    /// <summary>
    /// בדיקה: התחברות עם אימייל שאינו קיים מחזירה שגיאת InvalidCredentials.
    /// (לא מגלים שהאימייל לא קיים - מטעמי אבטחה)
    /// </summary>
    [Fact]
    public async Task LoginAsync_UserNotFound_ReturnsInvalidCredentials()
    {
        // כל חיפוש אימייל מחזיר null (לא נמצא)
        _usersMock.Setup(r => r.GetByEmailAsync(It.IsAny<string>())).ReturnsAsync((User?)null);

        var result = await _svc.LoginAsync(new LoginRequest("noone@test.com", "password123"));

        Assert.False(result.IsSuccess);
        Assert.Equal("Auth.InvalidCredentials", result.Error.Code); // אותה שגיאה כמו סיסמה שגויה
    }

    /// <summary>
    /// בדיקה: התחברות עם סיסמה שגויה מחזירה שגיאת InvalidCredentials.
    /// </summary>
    [Fact]
    public async Task LoginAsync_WrongPassword_ReturnsInvalidCredentials()
    {
        // Hash של הסיסמה הנכונה
        var hash = BC.HashPassword("correct_password");
        var user = new User
        {
            FullName = "Test User",
            Email = "test@test.com",
            PasswordHash = hash,
            Role = UserRole.Client
        };
        _usersMock.Setup(r => r.GetByEmailAsync("test@test.com")).ReturnsAsync(user);

        // מתחבר עם סיסמה שגויה
        var result = await _svc.LoginAsync(new LoginRequest("test@test.com", "wrong_password"));

        Assert.False(result.IsSuccess);
        Assert.Equal("Auth.InvalidCredentials", result.Error.Code);
    }

    // ─── שפה מועדפת ──────────────────────────────────────────────────────────

    private User ClientWithPassword(string lang = "he")
    {
        var user = new User
        {
            FullName = "Test User",
            Email = "test@test.com",
            PasswordHash = BC.HashPassword("password123"),
            Role = UserRole.Client,
            PreferredLanguage = lang
        };
        _usersMock.Setup(r => r.GetByEmailAsync("test@test.com")).ReturnsAsync(user);
        return user;
    }

    /// <summary>בדיקה: כניסה עם שפת ממשק חדשה שומרת אותה כשפה המועדפת.</summary>
    [Fact]
    public async Task LoginAsync_WithNewLanguage_SavesPreferredLanguage()
    {
        var user = ClientWithPassword("he");

        var result = await _svc.LoginAsync(new LoginRequest("test@test.com", "password123", "en"));

        Assert.True(result.IsSuccess);
        Assert.Equal("en", user.PreferredLanguage);
        _uowMock.Verify(u => u.SaveChangesAsync(), Times.Once);
    }

    /// <summary>בדיקה: אותה שפה או שפה לא נתמכת - אין שינוי ואין שמירה.</summary>
    [Theory]
    [InlineData("he")]
    [InlineData("fr")]
    [InlineData(null)]
    public async Task LoginAsync_SameOrUnsupportedLanguage_DoesNotSave(string? language)
    {
        var user = ClientWithPassword("he");

        var result = await _svc.LoginAsync(new LoginRequest("test@test.com", "password123", language));

        Assert.True(result.IsSuccess);
        Assert.Equal("he", user.PreferredLanguage);
        _uowMock.Verify(u => u.SaveChangesAsync(), Times.Never);
    }

    /// <summary>בדיקה: הרשמה שומרת את שפת הממשק.</summary>
    [Fact]
    public async Task RegisterAsync_WithEnglish_StoresPreferredLanguage()
    {
        var managed = ManagedClient("0501234567");
        _usersMock.Setup(r => r.FindByPhoneAsync("0501234567")).ReturnsAsync(managed);
        _usersMock.Setup(r => r.GetByEmailAsync(It.IsAny<string>())).ReturnsAsync((User?)null);

        var result = await _svc.RegisterAsync(
            new RegisterRequest("Dana Levi", "dana@test.com", "0501234567", "password123", "en"));

        Assert.True(result.IsSuccess);
        Assert.Equal("en", managed.PreferredLanguage);
    }
}
