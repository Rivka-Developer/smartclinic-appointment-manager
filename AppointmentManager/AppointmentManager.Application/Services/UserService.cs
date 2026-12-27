// =====================================
// קובץ: UserService.cs
// שכבה: Application → Services
// תפקיד: מימוש שירות ניהול משתמשים - פעולות קריאה בלבד.
//         אחראי על שליפת רשימת לקוחות ופרטי לקוח ספציפי.
// =====================================

using AppointmentManager.Application.DTOs;
using AppointmentManager.Domain;
using AppointmentManager.Domain.Common;
using AppointmentManager.Domain.Entities;
using AppointmentManager.Domain.Interfaces;
using AutoMapper;
using AppointmentManager.Application.Interfaces;
using BC = BCrypt.Net.BCrypt; // לסיסמה אקראית ל-ManagedClient

namespace AppointmentManager.Application.Services;

/// <summary>
/// מימוש שירות ניהול משתמשים.
/// </summary>
public class UserService(IUnitOfWork uow, IMapper mapper) : IUserService
{
    /// <summary>
    /// מחזיר עמוד של לקוחות עם מידע על הדפדוף.
    /// </summary>
    /// <param name="pageNumber">מספר עמוד (מתחיל מ-1)</param>
    /// <param name="pageSize">כמה לקוחות בכל עמוד</param>
    public async Task<Result<PagedResult<UserResponse>>> GetAllClientsAsync(int pageNumber, int pageSize)
    {
        // שליפת לקוחות עם כל התורים שלהם ומספר כולל
        // (clients, total) = Tuple Deconstruction - פריקת tuple לשני משתנים
        var (clients, total) = await uow.Users.GetAllClientsWithAppointmentsAsync(pageNumber, pageSize);

        // המרה מישויות הדומיין (User) ל-DTOs (UserResponse)
        // IEnumerable<UserResponse> - ניתן למעבר רציף על כל הפריטים
        var items = mapper.Map<IEnumerable<UserResponse>>(clients);

        // עטיפה באובייקט PagedResult עם מידע על הדפדוף
        return Result.Success(new PagedResult<UserResponse>(items, total, pageNumber, pageSize));
    }

    /// <summary>
    /// מחזיר פרטי לקוח ספציפי כולל כל היסטוריית התורים.
    /// </summary>
    /// <param name="userId">מזהה הלקוח המבוקש</param>
    public async Task<Result<UserHistoryResponse>> GetClientHistoryAsync(Guid userId)
    {
        // שליפת הלקוח עם כל התורים שלו (JOIN)
        var client = await uow.Users.GetClientWithHistoryAsync(userId);

        // אם הלקוח לא נמצא - החזרת שגיאה
        if (client == null)
            return Result.Failure<UserHistoryResponse>(Error.NotFound("User.NotFound", "הלקוח לא נמצא"));

        // המרה מישות הדומיין (User) ל-DTO (UserHistoryResponse)
        var response = mapper.Map<UserHistoryResponse>(client);

        return Result.Success(response);
    }

    /// <summary>
    /// מוחק לקוח ואת כל התורים שלו לצמיתות.
    /// </summary>
    public async Task<Result> DeleteUserAsync(Guid userId)
    {
        var deleted = await uow.Users.DeleteAsync(userId);

        if (!deleted)
            return Result.Failure(Error.NotFound("User.NotFound", "הלקוח לא נמצא"));

        await uow.SaveChangesAsync();
        return Result.Success();
    }

    /// <summary>
    /// מוסיף לקוחה מראש כ-ManagedClient (שם + טלפון בלבד).
    /// הלקוחה תוכל אחר כך להירשם בעצמה עם אותו מספר טלפון - ואז הרשומה תשודרג ל-Client.
    /// </summary>
    public async Task<Result<UserResponse>> CreateManagedClientAsync(CreateClientRequest request)
    {
        // מניעת כפילות: מספר הטלפון הוא המפתח לזיהוי הלקוחה בהרשמה
        var existing = await uow.Users.FindByPhoneAsync(request.PhoneNumber);
        if (existing != null)
            return Result.Failure<UserResponse>(PhoneExists);

        // אותו מבנה כמו ManagedClient שנוצר בקביעת תור ידנית:
        // אימייל פנימי ייחודי (השדה חובה וייחודי) וסיסמה אקראית שאיש לא יודע - אי אפשר להתחבר עד ההרשמה.
        var client = new User
        {
            FullName = request.FullName,
            PhoneNumber = request.PhoneNumber,
            Email = $"managed_{Guid.NewGuid():N}@internal.local",
            PasswordHash = BC.HashPassword(Guid.NewGuid().ToString()),
            Role = UserRole.ManagedClient
        };

        await uow.Users.AddAsync(client);
        try
        {
            await uow.SaveChangesAsync();
        }
        catch (UniqueConstraintViolationException)
        {
            // לחיצה כפולה / יצירה מקבילה (למשל בקביעת תור ידנית) - האינדקס הייחודי על הטלפון חסם כפילות
            return Result.Failure<UserResponse>(PhoneExists);
        }

        return Result.Success(mapper.Map<UserResponse>(client));
    }

    public async Task<string> GetLanguageAsync(Guid userId)
    {
        var user = await uow.Users.GetByIdAsync(userId);
        return Languages.Normalize(user?.PreferredLanguage);
    }

    public async Task<Result> SetLanguageAsync(Guid userId, string language)
    {
        if (!Languages.IsSupported(language))
            return Result.Failure(InvalidLanguage);

        var user = await uow.Users.GetByIdAsync(userId);
        if (user == null)
            return Result.Failure(AuthErrors.UserNotFound);

        if (user.PreferredLanguage != language)
        {
            user.PreferredLanguage = language;
            await uow.SaveChangesAsync();
        }
        return Result.Success();
    }

    /// <summary>שגיאה: קוד שפה שאינו נתמך.</summary>
    private static Error InvalidLanguage => Error.Validation("User.InvalidLanguage", "השפה שנבחרה אינה נתמכת.");

    /// <summary>שגיאה: כבר קיימת לקוחה עם מספר הטלפון.</summary>
    private static Error PhoneExists => Error.Conflict("User.PhoneExists", "כבר קיימת לקוחה עם מספר הטלפון הזה.");
}
