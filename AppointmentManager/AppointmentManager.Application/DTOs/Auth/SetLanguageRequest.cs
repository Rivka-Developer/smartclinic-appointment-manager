// =====================================
// קובץ: SetLanguageRequest.cs
// שכבה: Application → DTOs → Auth
// תפקיד: בקשה לעדכון השפה המועדפת של המשתמש המחובר (כשמחליפה שפה בממשק).
// =====================================

using System.ComponentModel.DataAnnotations;

namespace AppointmentManager.Application.DTOs.Auth;

/// <param name="Language">קוד השפה: "he" או "en"</param>
public record SetLanguageRequest([Required] string Language)
{
    /// <summary>בנאי ריק הנדרש ל-JSON Deserialization.</summary>
    public SetLanguageRequest() : this(string.Empty) { }
}
