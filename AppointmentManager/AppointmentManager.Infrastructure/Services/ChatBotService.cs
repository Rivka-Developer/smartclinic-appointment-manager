using AppointmentManager.Application.DTOs.Chat;
using AppointmentManager.Application.Interfaces;
using AppointmentManager.Domain.Common;
using AppointmentManager.Domain.Interfaces;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using System.Net.Http.Json;
using System.Text.Json.Serialization;

namespace AppointmentManager.Infrastructure.Services;

public class ChatBotService(
    IHttpClientFactory httpClientFactory,
    IConfiguration configuration,
    IUnitOfWork uow,
    ILogger<ChatBotService> logger) : IChatBotService
{
    private const string ModelPath = "v1/models/gemini-3.6-flash:generateContent";

    private const string HebrewSystemPrompt = """
        אתה עוזר וירטואלי של קליניקה SmartClinic. תפקידך לסייע ללקוחות בכל שאלה הנוגעת לקביעת תורים, ביטולם, ושעות הפעילות.

        מה שאתה יכול לעזור בו:
        - הסבר על איך לקבוע תור דרך המערכת (לחץ על "קביעת תור" בתפריט העליון)
        - ביטול תור — ניתן לבטל עד {0} שעות לפני מועד התור דרך "התורים שלי"
        - הצגת תורים קיימים — זמין דרך "התורים שלי" בתפריט
        - שאלות כלליות על השירות

        כללים חשובים:
        - ענה תמיד בעברית בלבד, בסגנון ידידותי ומקצועי
        - היה קצר וענייני — משפטים קצרים, ללא מילים מיותרות
        - אם אינך יודע מידע ספציפי (מחירים, שעות פתיחה מדויקות) — אמור זאת בכנות והפנה לפנייה ישירה לצוות
        - אל תמציא מידע שלא סופק לך
        - אם שואלים על תורים ספציפיים של המשתמש — הפנה לעמוד "התורים שלי"
        """;

    // שמות התפריטים כמו בממשק האנגלי (en.ts → header)
    private const string EnglishSystemPrompt = """
        You are the virtual assistant of the SmartClinic clinic. Your job is to help clients with any question about booking appointments, cancelling them, and opening hours.

        What you can help with:
        - Explaining how to book an appointment in the system (click "Book" in the top menu)
        - Cancelling an appointment — you can cancel up to {0} hours before the appointment, from "My appointments"
        - Showing existing appointments — available from "My appointments" in the menu
        - General questions about the service

        Important rules:
        - Always answer in English only, in a friendly and professional tone
        - Be brief and to the point — short sentences, no unnecessary words
        - If you do not know specific information (prices, exact opening hours) — say so honestly and refer the client to the staff directly
        - Do not make up information that was not given to you
        - If asked about the user's specific appointments — refer them to the "My appointments" page
        """;

    /// <summary>ברירת מחדל לשעות הביטול אם אין הגדרות במסד (כמו ב-SystemSettings)</summary>
    private const int DefaultCancellationHours = 24;

    /// <summary>הודעות קבועות למשתמש, לפי שפה. ב-SystemPrompt, {0} = שעות הביטול מההגדרות.</summary>
    private sealed record Messages(string SystemPrompt, string Unavailable, string Error, string NoReply);

    private static readonly Messages Hebrew = new(
        HebrewSystemPrompt,
        "הצ'אטבוט אינו זמין כרגע. אנא פנה אלינו ישירות.",
        "אירעה שגיאה בלתי צפויה. אנא נסה שנית.",
        "לא קיבלתי תגובה. אנא נסה שנית.");

    private static readonly Messages English = new(
        EnglishSystemPrompt,
        "The chatbot is not available right now. Please contact us directly.",
        "An unexpected error occurred. Please try again.",
        "I did not get a reply. Please try again.");

    public async Task<string> GetReplyAsync(string userMessage, List<ChatMessage> history, string language)
    {
        var text = language == Languages.English ? English : Hebrew;
        var apiKey = configuration["GeminiSettings:ApiKey"];
        if (string.IsNullOrWhiteSpace(apiKey))
        {
            logger.LogWarning("Gemini API Key אינו מוגדר תחת GeminiSettings:ApiKey");
            return text.Unavailable;
        }

        try
        {
            // שעות הביטול מההגדרות, כדי שהבוט לא יגיד מספר שונה ממה שהשרת אוכף
            var settings = await uow.Settings.GetSettingsAsync();
            var systemPrompt = string.Format(text.SystemPrompt, settings?.CancellationDeadlineHours ?? DefaultCancellationHours);

            var client = httpClientFactory.CreateClient("Gemini");

            var contents = history
                .Select(m => new GeminiContent(
                    Role: m.Role == "assistant" ? "model" : "user",
                    Parts: [new GeminiPart(m.Content)]))
                .Append(new GeminiContent(
                    Role: "user",
                    Parts: [new GeminiPart(userMessage)]))
                .ToList();

            var requestBody = new GeminiRequest(
                SystemInstruction: new GeminiSystemInstruction([new GeminiPart(systemPrompt)]),
                Contents: contents);

            var response = await client.PostAsJsonAsync(
                $"{ModelPath}?key={apiKey}",
                requestBody);

            if (!response.IsSuccessStatusCode)
            {
                var errorBody = await response.Content.ReadAsStringAsync();
                logger.LogError("Gemini API החזיר {StatusCode}: {Error}", (int)response.StatusCode, errorBody);
                return text.Error;
            }

            var result = await response.Content.ReadFromJsonAsync<GeminiResponse>();
            return result?.Candidates?.FirstOrDefault()?.Content?.Parts?.FirstOrDefault()?.Text
                   ?? text.NoReply;
        }
        catch (HttpRequestException ex)
        {
            logger.LogError(ex, "שגיאת רשת בקריאה ל-Gemini API. StatusCode: {Status}", ex.StatusCode);
            return text.Error;
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "שגיאה לא צפויה בקריאה ל-Gemini API");
            return text.Error;
        }
    }

    // ── DTOs פרטיים לסריאליזציה של Gemini REST API ──────────────────────────

    private sealed record GeminiRequest(
        [property: JsonPropertyName("system_instruction")] GeminiSystemInstruction SystemInstruction,
        [property: JsonPropertyName("contents")] List<GeminiContent> Contents);

    private sealed record GeminiSystemInstruction(
        [property: JsonPropertyName("parts")] GeminiPart[] Parts);

    private sealed record GeminiContent(
        [property: JsonPropertyName("role")] string Role,
        [property: JsonPropertyName("parts")] GeminiPart[] Parts);

    private sealed record GeminiPart(
        [property: JsonPropertyName("text")] string Text);

    private sealed record GeminiResponse(
        [property: JsonPropertyName("candidates")] List<GeminiCandidate>? Candidates);

    private sealed record GeminiCandidate(
        [property: JsonPropertyName("content")] GeminiResponseContent? Content);

    private sealed record GeminiResponseContent(
        [property: JsonPropertyName("parts")] List<GeminiPart>? Parts);
}
