using AppointmentManager.Api.Extensions;
using AppointmentManager.Application.DTOs.Chat;
using AppointmentManager.Application.Interfaces;
using AppointmentManager.Domain.Common;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using System.Security.Claims;

namespace AppointmentManager.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class ChatBotController(IChatBotService chatBotService, IUserService userService) : ControllerBase
{
    [HttpPost]
    [EnableRateLimiting("ChatLimiter")]
    public async Task<ActionResult<ChatResponse>> Chat([FromBody] ChatRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Message))
            return BadRequest(ResultExtensions.CreateProblemDetails(
                Error.Validation("Chat.EmptyMessage", "ההודעה לא יכולה להיות ריקה."), StatusCodes.Status400BadRequest));

        // שפת התשובה לפי השפה המועדפת של המשתמש המחובר
        var language = Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)
            ? await userService.GetLanguageAsync(userId)
            : Languages.Hebrew;

        var reply = await chatBotService.GetReplyAsync(request.Message, request.History, language);
        return Ok(new ChatResponse { Reply = reply });
    }
}
