// =====================================
// קובץ: CreateClientRequest.cs
// שכבה: Application → DTOs
// תפקיד: בקשה של המנהלת להוסיף לקוחה מראש (שם + טלפון).
//         רק לקוחה שהמנהלת הוסיפה יכולה להירשם בעצמה למערכת.
// =====================================

using System.ComponentModel.DataAnnotations;

namespace AppointmentManager.Application.DTOs;

/// <summary>
/// נתוני לקוחה שהמנהלת מוסיפה ידנית.
/// </summary>
/// <param name="FullName">שם מלא (2-100 תווים)</param>
/// <param name="PhoneNumber">מספר טלפון ישראלי - המפתח לזיהוי הלקוחה בעת ההרשמה</param>
public record CreateClientRequest(
    [Required][MinLength(2)][MaxLength(100)] string FullName,
    [Required][RegularExpression(
        @"^0[2-9]\d{7,8}$",
        ErrorMessage = "מספר טלפון לא תקין. יש להזין מספר ישראלי תקין (לדוגמה: 0501234567)")]
        string PhoneNumber)
{
    /// <summary>
    /// בנאי ריק הנדרש ל-JSON Deserialization.
    /// </summary>
    public CreateClientRequest() : this(string.Empty, string.Empty) { }
}
