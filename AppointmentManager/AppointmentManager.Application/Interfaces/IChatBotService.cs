using AppointmentManager.Application.DTOs.Chat;

namespace AppointmentManager.Application.Interfaces;

public interface IChatBotService
{
    /// <param name="language">שפת המשתמש ("he"/"en") - קובעת את שפת התשובה והודעות השגיאה</param>
    Task<string> GetReplyAsync(string userMessage, List<ChatMessage> history, string language);
}
