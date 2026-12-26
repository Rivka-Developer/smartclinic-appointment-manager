// =====================================
// קובץ: AdminDay.cs
// שכבה: Application → DTOs
// תפקיד: פריט בתשובת GET api/appointments/admin-week (מנהלת בלבד).
//         יום אחד ביומן המנהלת: המשמרות שלו והחלונות הפנויים שבהם.
//         מחליף קריאה נפרדת לכל יום (משמרות + זמינות) בקריאה אחת לכל השבוע.
// =====================================

namespace AppointmentManager.Application.DTOs;

/// <summary>יום אחד ביומן המנהלת.</summary>
/// <param name="Date">התאריך</param>
/// <param name="Shifts">המשמרות ביום, ממוינות לפי שעת התחלה</param>
/// <param name="FreeBlocks">החלונות הפנויים ביום (כמו ב-available-slots)</param>
public record AdminDay(DateTime Date, List<WorkShiftResponse> Shifts, List<TimeBlockDto> FreeBlocks);
