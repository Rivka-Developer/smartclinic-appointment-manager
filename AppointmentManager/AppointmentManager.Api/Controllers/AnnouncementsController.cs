// =====================================
// קובץ: AnnouncementsController.cs
// שכבה: API → Controllers
// תפקיד: הודעות כלליות מהמנהלת לכל הלקוחות.
//         GET    /api/announcements                         – ההודעות שמוצגות היום (כל משתמשת מחוברת)
//         GET    /api/announcements/admin                   – כל ההודעות + מצב השליחה (מנהלת)
//         POST   /api/announcements/admin                   – פרסום הודעה; דחופה נשלחת גם במייל (מנהלת)
//         PUT    /api/announcements/admin/{id}              – עריכה (מנהלת)
//         DELETE /api/announcements/admin/{id}              – מחיקה (מנהלת)
//         POST   /api/announcements/admin/{id}/send-email   – שליחת הודעה קיימת במייל (מנהלת)
// =====================================

using AppointmentManager.Api.Extensions;
using AppointmentManager.Application.DTOs;
using AppointmentManager.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace AppointmentManager.Api.Controllers
{
    [Authorize]
    [ApiController]
    [Route("api/announcements")]
    public class AnnouncementsController(IAnnouncementService announcementService) : ControllerBase
    {
        [HttpGet]
        public async Task<IActionResult> GetActive() =>
            (await announcementService.GetActiveAsync()).ToActionResult();

        // ── endpoints מנהלת ──────────────────────────────────────────────────

        [HttpGet("admin")]
        [Authorize(Roles = "Admin")]
        public async Task<IActionResult> GetAll() =>
            (await announcementService.GetAllAdminAsync()).ToActionResult();

        [HttpPost("admin")]
        [Authorize(Roles = "Admin")]
        public async Task<IActionResult> Create([FromBody] CreateAnnouncementRequest request) =>
            (await announcementService.CreateAsync(request)).ToActionResult();

        [HttpPut("admin/{id:guid}")]
        [Authorize(Roles = "Admin")]
        public async Task<IActionResult> Update(Guid id, [FromBody] UpdateAnnouncementRequest request) =>
            (await announcementService.UpdateAsync(id, request)).ToActionResult();

        [HttpDelete("admin/{id:guid}")]
        [Authorize(Roles = "Admin")]
        public async Task<IActionResult> Delete(Guid id)
        {
            var result = await announcementService.DeleteAsync(id);
            return result.IsSuccess ? NoContent() : result.ToActionResult();
        }

        [HttpPost("admin/{id:guid}/send-email")]
        [Authorize(Roles = "Admin")]
        public async Task<IActionResult> SendEmail(Guid id) =>
            (await announcementService.SendEmailAsync(id)).ToActionResult();
    }
}
