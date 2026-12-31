// =====================================
// קובץ: IStatsService.cs
// שכבה: Application → Interfaces
// תפקיד: חוזה לשירות הסטטיסטיקות של המנהלת.
// =====================================

using AppointmentManager.Application.DTOs;
using AppointmentManager.Domain.Common;

namespace AppointmentManager.Application.Interfaces;

public interface IStatsService
{
    /// <summary>
    /// סטטיסטיקות לימים from עד to (כולל), עד StatsErrors.MaxRangeDays ימים.
    /// התוצאה נשמרת במטמון לכמה דקות.
    /// </summary>
    Task<Result<AdminStatsResponse>> GetAdminStatsAsync(DateTime from, DateTime to);
}
