// =====================================
// קובץ: StatsController.cs
// שכבה: API → Controllers
// תפקיד: סטטיסטיקות למנהלת.
//         GET /api/admin/stats?from=2026-10-01&to=2026-12-30 – תפוסה, מגמה, ביטולים ולקוחות (עד 366 ימים)
// =====================================

using AppointmentManager.Api.Extensions;
using AppointmentManager.Application.Helpers;
using AppointmentManager.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace AppointmentManager.Api.Controllers
{
    [Authorize(Roles = "Admin")]
    [ApiController]
    [Route("api/admin/stats")]
    public class StatsController(IStatsService statsService) : ControllerBase
    {
        [HttpGet]
        public async Task<IActionResult> Get([FromQuery] DateTime from, [FromQuery] DateTime to) =>
            (await statsService.GetAdminStatsAsync(DateTimeHelpers.AsUtc(from), DateTimeHelpers.AsUtc(to))).ToActionResult();
    }
}
