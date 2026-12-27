using AppointmentManager.Application.DTOs.Auth;
using AppointmentManager.Application.Interfaces;
using AppointmentManager.Api.Extensions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace AppointmentManager.Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [EnableRateLimiting("AuthLimiter")]
    public class AuthController(IAuthService authService, IWebHostEnvironment env) : ControllerBase
    {
        [HttpPost("register")]
        public async Task<IActionResult> Register([FromBody] RegisterRequest request)
        {
            var result = await authService.RegisterAsync(request);
            if (!result.IsSuccess) return result.ToActionResult();
            SetAuthCookie(result.Value.Token);
            return Ok(new { result.Value.FullName, result.Value.Role });
        }

        [HttpPost("login")]
        public async Task<IActionResult> Login([FromBody] LoginRequest request)
        {
            var result = await authService.LoginAsync(request);
            if (!result.IsSuccess) return result.ToActionResult();
            SetAuthCookie(result.Value.Token);
            return Ok(new { result.Value.FullName, result.Value.Role });
        }

        [HttpPost("google")]
        public async Task<IActionResult> Google([FromBody] GoogleLoginRequest request)
        {
            var result = await authService.GoogleLoginAsync(request);
            if (!result.IsSuccess) return result.ToActionResult();
            SetAuthCookie(result.Value.Token);
            return Ok(new { result.Value.FullName, result.Value.Role });
        }

        [HttpPost("logout")]
        public IActionResult Logout()
        {
            // המחיקה חייבת לשאת את אותן הגדרות כמו היצירה: בייצור העוגייה היא SameSite=None; Secure,
            // ודפדפן מתעלם מ-Set-Cookie של מחיקה בלי SameSite=None בתגובה cross-site - והמשתמשת נשארת מחוברת.
            Response.Cookies.Delete("access_token", AuthCookieOptions());
            return NoContent();
        }

        private void SetAuthCookie(string token)
        {
            var options = AuthCookieOptions();
            options.Expires = DateTimeOffset.UtcNow.AddHours(2);
            Response.Cookies.Append("access_token", token, options);
        }

        /// <summary>הגדרות עוגיית ה-JWT - משותפות ליצירה ולמחיקה.</summary>
        private CookieOptions AuthCookieOptions()
        {
            var isDev = env.IsDevelopment();
            return new CookieOptions
            {
                HttpOnly = true,
                Secure = !isDev,                          // Secure רק בייצור
                // SameSite=None נדרש בייצור כי ה-Frontend (Static Web Apps) וה-API (App Service)
                // יושבים על דומיינים שונים — קוקי Strict/Lax לא היה נשלח בבקשות cross-site
                SameSite = isDev ? SameSiteMode.Lax : SameSiteMode.None
            };
        }
    }
}
