// =====================================
// קובץ: DayLoad.cs
// שכבה: Application → DTOs
// תפקיד: פריט בתשובת GET api/appointments/day-load (מנהלת בלבד).
//         סיכום עומס של יום אחד ללוח החודשי ביומן המנהלת: כמה דקות משמרת פתוחות,
//         כמה מהן תפוסות בתורים, וכמה תורים יש. יום בלי משמרת = ShiftMinutes 0.
// =====================================

namespace AppointmentManager.Application.DTOs;

/// <summary>עומס של יום אחד ביומן המנהלת.</summary>
/// <param name="Date">התאריך</param>
/// <param name="ShiftMinutes">סך דקות המשמרות ביום (0 = אין משמרת)</param>
/// <param name="BookedMinutes">סך דקות התורים הפעילים ביום</param>
/// <param name="AppointmentCount">מספר התורים הפעילים ביום</param>
public record DayLoad(DateTime Date, int ShiftMinutes, int BookedMinutes, int AppointmentCount);
