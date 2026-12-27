// =====================================
// קובץ: AuthService.cs
// שכבה: Application → Services
// תפקיד: מימוש שירות האימות - הרשמה והתחברות.
//         אחראי על: בדיקת כפילות אימייל, הצפנת סיסמאות, יצירת JWT Token.
//         JWT (JSON Web Token) = מחרוזת מוצפנת שמכילה מידע על המשתמש
//         ומועברת בכל בקשה לאימות הזהות.
// =====================================

using System.IdentityModel.Tokens.Jwt; // לעבודה עם JWT Tokens
using System.Security.Claims;           // ל-Claims (פיסות מידע בתוך ה-Token)
using System.Text;                      // ל-Encoding.UTF8
using AppointmentManager.Application.DTOs.Auth;
using AppointmentManager.Application.Interfaces;
using AppointmentManager.Domain;
using AppointmentManager.Domain.Entities;
using AppointmentManager.Domain.Interfaces;
using AppointmentManager.Domain.Common;
using Google.Apis.Auth;                   // לאימות ID Token מול Google
using Microsoft.Extensions.Configuration; // לקריאת הגדרות מ-appsettings.json
using Microsoft.Extensions.Logging;       // ללוגים
using Microsoft.IdentityModel.Tokens;     // ל-SymmetricSecurityKey ו-SigningCredentials
using BC = BCrypt.Net.BCrypt;             // כינוי קצר לספריית BCrypt לצורך הצפנת סיסמאות

namespace AppointmentManager.Application.Services;

/// <summary>
/// מימוש שירות האימות.
/// Primary Constructor: הפרמטרים מוזרקים אוטומטית על ידי ה-DI Container.
/// IUnitOfWork = גישה לכל ה-Repositories.
/// IConfiguration = גישה לקובץ ההגדרות (appsettings.json).
/// </summary>
public class AuthService(IUnitOfWork uow, IConfiguration config, ILogger<AuthService> logger) : IAuthService
{
    /// <summary>
    /// רושם לקוחה למערכת - רק אם המנהלת הזינה מראש את מספר הטלפון שלה.
    /// המנהלת יוצרת רשומת ManagedClient (שם + טלפון); בהרשמה הרשומה הזו "משודרגת"
    /// לחשבון Client מלא (אימייל + סיסמה). המזהה נשמר, כך שתורים שהמנהלת כבר קבעה
    /// ללקוחה נשארים מקושרים אליה.
    /// </summary>
    public async Task<Result<AuthResponse>> RegisterAsync(RegisterRequest request)
    {
        // בדיקה ראשונה: האם המנהלת הזינה את מספר הטלפון?
        // נבדק לפני האימייל, כדי לא לחשוף למי שאינה מורשית אילו אימיילים קיימים במערכת.
        var user = await uow.Users.FindByPhoneAsync(request.PhoneNumber);
        if (user == null)
            return Result.Failure<AuthResponse>(AuthErrors.PhoneNotApproved); // המספר לא הוזן על ידי המנהלת

        // קיים כבר חשבון Client עם המספר - הלקוחה כבר נרשמה בעבר
        if (user.Role != UserRole.ManagedClient)
            return Result.Failure<AuthResponse>(AuthErrors.PhoneAlreadyRegistered);

        // בדיקה: האם האימייל כבר תפוס על ידי משתמש אחר?
        var existingUser = await uow.Users.GetByEmailAsync(request.Email);
        if (existingUser != null)
            return Result.Failure<AuthResponse>(AuthErrors.UserAlreadyExists); // שגיאה: אימייל קיים

        // שדרוג הרשומה הקיימת לחשבון מלא (מחליף את האימייל הפנימי והסיסמה האקראית)
        user.FullName = request.FullName;
        user.Email = request.Email;
        user.PasswordHash = BC.HashPassword(request.Password); // הצפנת הסיסמה - לא שומרים את הסיסמה המקורית!
        user.Role = UserRole.Client; // רישום עצמאי מקבל תפקיד Client (לא Admin)
        ApplyLanguage(user, request.Language); // שפת הממשק בזמן ההרשמה

        // שמירה בפועל לבסיס הנתונים (EF עוקב אחרי הישות ומזהה את השינויים).
        // Role מוגדר כ-Concurrency Token: אם הרשמה מקבילה כבר שדרגה את הרשומה - נקבל Conflict ולא דריסה.
        try
        {
            await uow.SaveChangesAsync();
        }
        catch (ConcurrencyConflictException)
        {
            return Result.Failure<AuthResponse>(AuthErrors.PhoneAlreadyRegistered); // הרשמה מקבילה הקדימה
        }
        catch (UniqueConstraintViolationException)
        {
            return Result.Failure<AuthResponse>(AuthErrors.UserAlreadyExists); // האימייל נתפס במקביל
        }

        // יצירת JWT Token עבור המשתמש החדש
        var token = GenerateJwtToken(user);

        // בניית התגובה שתוחזר ל-Frontend
        var response = new AuthResponse(token, user.FullName, user.Role.ToString());

        return Result.Success(response); // הצלחה עם ה-Token
    }

    /// <summary>
    /// מאמת משתמש ומתחבר למערכת.
    /// </summary>
    public async Task<Result<AuthResponse>> LoginAsync(LoginRequest request)
    {
        // חיפוש המשתמש לפי אימייל
        var user = await uow.Users.GetByEmailAsync(request.Email);

        // בדיקת קיום המשתמש ואימות הסיסמה
        // BC.Verify = בודק אם הסיסמה שהוזנה תואמת ל-Hash השמור
        // (לא ניתן "לפענח" Hash - רק לאמת)
        // PasswordHash == null אצל משתמשים שנרשמו רק דרך Google - אין להם סיסמה לאמת מולה.
        if (user == null || user.PasswordHash == null || !BC.Verify(request.Password, user.PasswordHash))
            return Result.Failure<AuthResponse>(AuthErrors.InvalidCredentials); // שגיאה כללית (לא מפרטים מה שגוי)

        // שמירת שפת הממשק כשפה המועדפת (רק אם השתנתה)
        if (ApplyLanguage(user, request.Language))
            await uow.SaveChangesAsync();

        // יצירת Token
        var token = GenerateJwtToken(user);
        var response = new AuthResponse(token, user.FullName, user.Role.ToString());

        return Result.Success(response);
    }

    /// <summary>
    /// מתחבר עם חשבון Google. לא יוצר משתמש חדש - הרשמה נעשית רק דרך טופס ההרשמה
    /// (כדי שגם מספר טלפון, ש-Google לא מספקת, ייאסף).
    /// </summary>
    public async Task<Result<AuthResponse>> GoogleLoginAsync(GoogleLoginRequest request)
    {
        GoogleJsonWebSignature.Payload payload;
        try
        {
            // אימות ה-ID Token מול שרתי Google: בודק חתימה, תוקף, ושה-Audience תואם ל-Client ID שלנו.
            // Trim: משתני סביבה שהוזנו ידנית (כמו ב-Render) עלולים להכיל רווח מוביל/נגרר בלתי-נראה,
            // שגורם להשוואת ה-aud להיכשל למרות שהערכים נראים זהים.
            payload = await GoogleJsonWebSignature.ValidateAsync(request.IdToken, new GoogleJsonWebSignature.ValidationSettings
            {
                Audience = new[] { config["Authentication:Google:ClientId"]!.Trim() }
            });
        }
        catch (InvalidJwtException ex)
        {
            // לוג מפורט זמני לאבחון כשל אימות מול Google (Audience שגוי? טוקן פג תוקף? Issuer לא תקין?)
            // פענוח ה-payload בלי אימות חתימה - רק כדי לראות מה ה-aud/iss בפועל בטוקן שהתקבל.
            string rawPayload = "N/A";
            try
            {
                var parts = request.IdToken.Split('.');
                if (parts.Length > 1)
                {
                    var s = parts[1].Replace('-', '+').Replace('_', '/');
                    s = s.PadRight(s.Length + (4 - s.Length % 4) % 4, '=');
                    rawPayload = Encoding.UTF8.GetString(Convert.FromBase64String(s));
                }
            }
            catch { /* פענוח דיבוג בלבד - כשל כאן לא אמור לחסום את תגובת השגיאה המקורית */ }

            // דיבוג בלבד: הדפסת קוד ה-Unicode (hex) של כל תו בערך המוגדר, כדי לחשוף תווים "בלתי-נראים"
            // (למשל מקף לא-רגיל) שנראים זהים בעין אבל שוברים השוואת מחרוזות מדויקת.
            var configuredValue = config["Authentication:Google:ClientId"] ?? string.Empty;
            var hexCodes = string.Join(" ", configuredValue.Select(c => ((int)c).ToString("X4")));

            logger.LogWarning(ex, "Google ID token rejected. ConfiguredAudience={ConfiguredAudience} ConfiguredAudienceHex={ConfiguredAudienceHex} RawPayload={RawPayload}",
                configuredValue, hexCodes, rawPayload);
            return Result.Failure<AuthResponse>(AuthErrors.InvalidGoogleToken);
        }

        // חיפוש משתמש קיים לפי אימייל - כניסה עם Google מיועדת רק למשתמשים שכבר רשומים.
        // הרשמה נעשית אך ורק דרך טופס ההרשמה, כדי לאסוף גם מספר טלפון (ש-Google לא מספקת).
        var user = await uow.Users.GetByEmailAsync(payload.Email);

        if (user == null)
        {
            return Result.Failure<AuthResponse>(AuthErrors.GoogleAccountNotFound);
        }

        var changed = ApplyLanguage(user, request.Language); // שפת הממשק בזמן הכניסה
        if (user.GoogleId == null)
        {
            // משתמש קיים שנרשם עם סיסמה - קישור חשבון Google אליו.
            user.GoogleId = payload.Subject;
            changed = true;
        }
        if (changed)
            await uow.SaveChangesAsync(); // שמירה אחת לשני השינויים

        var token = GenerateJwtToken(user);
        var response = new AuthResponse(token, user.FullName, user.Role.ToString());
        return Result.Success(response);
    }

    /// <summary>
    /// מעדכן את השפה המועדפת אם התקבלה שפה נתמכת ששונה מהשמורה.
    /// מחזיר true אם היה שינוי (וצריך לשמור).
    /// </summary>
    private static bool ApplyLanguage(User user, string? language)
    {
        if (!Languages.IsSupported(language) || user.PreferredLanguage == language)
            return false;
        user.PreferredLanguage = language!;
        return true;
    }

    /// <summary>
    /// יוצר JWT Token עם פרטי המשתמש כ-Claims.
    /// JWT = שלושה חלקים מוצפנים: Header.Payload.Signature
    /// Claims = פיסות מידע בתוך ה-Payload (מה המשתמש יודע עליו עצמו).
    /// </summary>
    private string GenerateJwtToken(User user)
    {
        // יצירת מפתח ה-Signing מהקונפיגורציה (חייב להיות לפחות 32 תווים)
        var securityKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(config["Jwt:Key"]!));

        // הגדרת אלגוריתם החתימה: HmacSha256
        var credentials = new SigningCredentials(securityKey, SecurityAlgorithms.HmacSha256);

        // הגדרת ה-Claims - פרטים שיהיו בתוך ה-Token
        var claims = new[]
        {
            new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()), // מזהה המשתמש - לשליפה בכל בקשה
            new Claim(ClaimTypes.Email, user.Email),                  // האימייל
            new Claim(ClaimTypes.Role, user.Role.ToString()),         // התפקיד - לבדיקת הרשאות
            new Claim("FullName", user.FullName)                      // שם מלא - להצגה בממשק
        };

        // בניית ה-Token
        var token = new JwtSecurityToken(
            issuer: config["Jwt:Issuer"],         // מי הנפיק את ה-Token (שם השרת)
            audience: config["Jwt:Audience"],     // למי ה-Token מיועד (שם האפליקציה)
            claims: claims,                       // הפרטים שבתוך ה-Token
            expires: DateTime.UtcNow.AddHours(2),  // ה-Token תקף ל-2 שעות
            signingCredentials: credentials);     // החתימה הדיגיטלית

        // המרת ה-Token לפורמט מחרוזת (Base64URL)
        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}
