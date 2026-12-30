// =====================================
// קובץ: AdminStatsDtos.cs
// שכבה: Application → DTOs
// תפקיד: התשובה של GET api/admin/stats (מנהלת בלבד).
//         השרת מחזיר דקות ומספרים גולמיים, והאחוזים מחושבים בצד הלקוח,
//         כדי שכל מספר במסך יהיה עקבי עם המספרים שממנו הוא נגזר.
//         "תפוס" = סך משכי התורים שלא בוטלו (בלי ההפסקה שבין תורים), כמו במפת העומס ביומן.
// =====================================

namespace AppointmentManager.Application.DTOs;

/// <summary>סטטיסטיקות לטווח תאריכים.</summary>
/// <param name="From">היום הראשון בטווח</param>
/// <param name="To">היום האחרון בטווח (כולל)</param>
/// <param name="Summary">סיכום כללי לכל הטווח</param>
/// <param name="Heatmap">תפוסה לפי יום בשבוע ושעה: תא לכל צירוף שיש בו משמרת או תור</param>
/// <param name="TrendUnit">"week" (טווח עד 62 ימים) או "month"</param>
/// <param name="Trend">תורים ותפוסה לכל שבוע או חודש בטווח, לפי הסדר</param>
/// <param name="Clients">לקוחות חדשות מול חוזרות</param>
/// <param name="WeakSlots">השעות שהכי פחות מתמלאות (עד 5), מהריקה ביותר</param>
public record AdminStatsResponse(
    DateTime From,
    DateTime To,
    StatsSummary Summary,
    List<HeatmapCell> Heatmap,
    string TrendUnit,
    List<TrendPoint> Trend,
    ClientMix Clients,
    List<HeatmapCell> WeakSlots);

/// <param name="Appointments">תורים שלא בוטלו</param>
/// <param name="Cancelled">תורים שבוטלו</param>
/// <param name="ShiftMinutes">סך דקות המשמרות</param>
/// <param name="BookedMinutes">סך דקות התורים שלא בוטלו</param>
/// <param name="UniqueClients">כמה לקוחות שונות היו להן תורים שלא בוטלו</param>
public record StatsSummary(int Appointments, int Cancelled, int ShiftMinutes, int BookedMinutes, int UniqueClients);

/// <summary>שעה אחת ביום אחד בשבוע, מצטבר על כל הטווח (למשל: כל ימי שני בין 10:00 ל-11:00).</summary>
/// <param name="DayOfWeek">0 = ראשון ... 6 = שבת</param>
/// <param name="Hour">השעה העגולה שבה מתחיל התא (0–23)</param>
public record HeatmapCell(int DayOfWeek, int Hour, int ShiftMinutes, int BookedMinutes);

/// <param name="Start">תחילת השבוע (יום ראשון) או החודש (היום הראשון בו)</param>
public record TrendPoint(DateTime Start, int Appointments, int Cancelled, int ShiftMinutes, int BookedMinutes);

/// <param name="New">לקוחות שהתור הראשון שלהן אי פעם נמצא בטווח</param>
/// <param name="Returning">לקוחות שהיו להן תורים גם לפני הטווח</param>
public record ClientMix(int New, int Returning);
