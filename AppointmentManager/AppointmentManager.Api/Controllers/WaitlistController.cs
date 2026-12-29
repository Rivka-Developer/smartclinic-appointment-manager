// =====================================
// קובץ: WaitlistController.cs
// שכבה: API → Controllers
// תפקיד: רשימת ההמתנה.
//         POST   /api/waitlist                          – הרשמה ליום ולחלק יום (לקוחה)
//         GET    /api/waitlist/mine                     – הרישומים שלי מהיום והלאה (לקוחה)
//         DELETE /api/waitlist/{id}                     – הסרת רישום שלי (לקוחה)
//         GET    /api/waitlist/admin?from=…&to=…        – כל הרישומים בטווח, עם שמות (מנהלת, עד 42 ימים)
//         המיילים נשלחים ברקע אחרי ביטול או שינוי משמרת – אין כאן endpoint לשליחה.
// =====================================

using System.Security.Claims;
using AppointmentManager.Api.Extensions;
using AppointmentManager.Application.DTOs;
using AppointmentManager.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace AppointmentManager.Api.Controllers
{
    [Authorize]
    [ApiController]
    [Route("api/waitlist")]
    public class WaitlistController(IWaitlistService waitlistService) : ControllerBase
    {
        [HttpPost]
        [Authorize(Roles = "Client")]
        public async Task<IActionResult> Join([FromBody] JoinWaitlistRequest request)
        {
            if (CurrentUserId() is not { } userId) return Unauthorized();
            return (await waitlistService.JoinAsync(userId, request)).ToActionResult();
        }

        [HttpGet("mine")]
        [Authorize(Roles = "Client")]
        public async Task<IActionResult> GetMine()
        {
            if (CurrentUserId() is not { } userId) return Unauthorized();
            return (await waitlistService.GetMineAsync(userId)).ToActionResult();
        }

        [HttpDelete("{id:guid}")]
        [Authorize(Roles = "Client")]
        public async Task<IActionResult> Leave(Guid id)
        {
            if (CurrentUserId() is not { } userId) return Unauthorized();
            var result = await waitlistService.LeaveAsync(userId, id);
            return result.IsSuccess ? NoContent() : result.ToActionResult();
        }

        // ── endpoints מנהלת ──────────────────────────────────────────────────

        [HttpGet("admin")]
        [Authorize(Roles = "Admin")]
        public async Task<IActionResult> GetAdminRange([FromQuery] DateTime from, [FromQuery] DateTime to) =>
            (await waitlistService.GetAdminRangeAsync(from, to)).ToActionResult();

        private Guid? CurrentUserId() =>
            Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;
    }
}
