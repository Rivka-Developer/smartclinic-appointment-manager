// =====================================
// קובץ: FeedbackController.cs
// שכבה: API → Controllers
// תפקיד: קבלת פניות מפס "האתר בהרצה" (תקלה / בעיה / הצעה).
//         פתוח גם לאורחות (מסך ההתחברות). כשיש התחברות – הפרטים נלקחים מה-JWT.
// =====================================

using System.Security.Claims;
using AppointmentManager.Api.Extensions;
using AppointmentManager.Application.DTOs;
using AppointmentManager.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace AppointmentManager.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[AllowAnonymous]
public class FeedbackController(IFeedbackService feedbackService) : ControllerBase
{
    [HttpPost]
    [EnableRateLimiting("FeedbackLimiter")]
    public async Task<IActionResult> Send([FromBody] FeedbackRequest request)
    {
        FeedbackSender? sender = null;
        if (User.Identity?.IsAuthenticated == true)
        {
            sender = new FeedbackSender(
                User.FindFirstValue("FullName") ?? string.Empty,
                User.FindFirstValue(ClaimTypes.Email) ?? string.Empty,
                User.FindFirstValue(ClaimTypes.Role) ?? string.Empty);
        }

        var result = await feedbackService.SendAsync(request, sender, Request.Headers.UserAgent.ToString());
        return result.ToActionResult();
    }
}
