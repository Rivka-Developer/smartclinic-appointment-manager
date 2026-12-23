// =====================================
// קובץ: DayAvailability.cs
// שכבה: Application → DTOs
// תפקיד: פריט בתשובת GET api/appointments/range-availability.
//         סיכום יום אחד ללוח החודשי: מצב ומספר השעות הפנויות, בלי רשימת השעות עצמן.
//         המספר מחושב מאותה פונקציה של הלוח השבועי, ולכן תמיד תואם לו.
// =====================================

namespace AppointmentManager.Application.DTOs;

/// <summary>סיכום יום אחד בלוח החודשי.</summary>
/// <param name="Date">התאריך</param>
/// <param name="Status">מצב היום (כמו בלוח השבועי)</param>
/// <param name="FreeCount">כמה שעות התחלה פנויות יש ביום למשך המבוקש</param>
public record DayAvailability(DateTime Date, DayBookingStatus Status, int FreeCount);
