// =====================================
// קובץ: StatsService.cs
// שכבה: Application → Services
// תפקיד: סטטיסטיקות למנהלת: תפוסה לפי יום ושעה, מגמה לאורך זמן,
//         אחוז ביטולים, לקוחות חדשות מול חוזרות, והשעות שהכי פחות מתמלאות.
//
//         שלוש שאילתות לכל הטווח (משמרות, תורים, ולקוחות עם תורים קודמים),
//         והחישוב עצמו בזיכרון, בפונקציה סטטית (Build) שקל לבדוק בטסטים.
//         התוצאה נשמרת במטמון לכמה דקות, כדי שמעבר הלוך-חזור בין טווחים לא יעיר את Neon שוב.
//
//         השעות נספרות לפי שעון ישראל, כמו שהן נשמרות (ראה IsraelClock).
// =====================================

using AppointmentManager.Application.DTOs;
using AppointmentManager.Application.Helpers;
using AppointmentManager.Application.Interfaces;
using AppointmentManager.Domain;
using AppointmentManager.Domain.Common;
using AppointmentManager.Domain.Entities;
using AppointmentManager.Domain.Interfaces;
using Microsoft.Extensions.Caching.Memory;

namespace AppointmentManager.Application.Services;

public class StatsService(IUnitOfWork uow, IMemoryCache cache) : IStatsService
{
    public static readonly TimeSpan CacheDuration = TimeSpan.FromMinutes(5);

    /// <summary>עד כמה ימים המגמה מוצגת לפי שבועות. מעבר לזה – לפי חודשים.</summary>
    public const int WeeklyTrendMaxDays = 62;

    /// <summary>שעה נחשבת "לא מתמלאת" רק אם הייתה פתוחה לפחות כך דקות בטווח (כלומר לפחות פעמיים).</summary>
    public const int WeakSlotMinShiftMinutes = 120;

    /// <summary>שעה נחשבת "לא מתמלאת" אם פחות ממחצית הזמן שלה נתפס.</summary>
    public const double WeakSlotMaxOccupancy = 0.5;

    public const int MaxWeakSlots = 5;

    public async Task<Result<AdminStatsResponse>> GetAdminStatsAsync(DateTime from, DateTime to)
    {
        var first = DateTimeHelpers.AsUtc(from.Date);
        var last = DateTimeHelpers.AsUtc(to.Date);
        var dayCount = (last - first).TotalDays + 1;
        if (dayCount < 1 || dayCount > StatsErrors.MaxRangeDays)
            return Result.Failure<AdminStatsResponse>(StatsErrors.InvalidRange);

        var cacheKey = $"AdminStats:{first:yyyyMMdd}-{last:yyyyMMdd}";
        if (cache.TryGetValue(cacheKey, out AdminStatsResponse? cached) && cached != null)
            return Result.Success(cached);

        // השאילתות ברצף ולא במקביל: DbContext אחד לא תומך בשתי שאילתות בו-זמנית
        var shifts = (await uow.Shifts.GetByDateRangeAsync(first, last)).ToList();
        var apps = await uow.Appointments.GetAllForStatsAsync(first, last.AddDays(1));
        var clientIds = apps.Where(IsActive).Select(a => a.ClientId).Distinct().ToList();
        var returning = await uow.Appointments.GetClientsWithAppointmentsBeforeAsync(clientIds, first);

        var stats = Build(first, last, shifts, apps, returning);
        cache.Set(cacheKey, stats, CacheDuration);
        return Result.Success(stats);
    }

    /// <summary>
    /// החישוב עצמו, בלי גישה למסד.
    /// apps כולל גם תורים שבוטלו; returningClients = לקוחות שהיו להן תורים לפני first.
    /// </summary>
    public static AdminStatsResponse Build(
        DateTime first, DateTime last,
        IReadOnlyCollection<WorkShift> shifts,
        IReadOnlyCollection<Appointment> apps,
        IReadOnlySet<Guid> returningClients)
    {
        var active = apps.Where(IsActive).ToList();
        var weekly = (last - first).TotalDays + 1 <= WeeklyTrendMaxDays;

        // ── תפוסה לפי יום בשבוע ושעה ─────────────────────────────────────────
        var cells = new Dictionary<(int Day, int Hour), Totals>();
        foreach (var s in shifts)
            AddByHour(cells, s.Date.Date + s.StartTime, s.Date.Date + s.EndTime, isShift: true);
        foreach (var a in active)
            AddByHour(cells, a.StartTime, a.EndTime, isShift: false);

        var heatmap = cells
            .OrderBy(c => c.Key.Day).ThenBy(c => c.Key.Hour)
            .Select(c => new HeatmapCell(c.Key.Day, c.Key.Hour, c.Value.ShiftMinutes, c.Value.BookedMinutes))
            .ToList();

        var weakSlots = heatmap
            .Where(c => c.ShiftMinutes >= WeakSlotMinShiftMinutes && Occupancy(c) < WeakSlotMaxOccupancy)
            .OrderBy(Occupancy).ThenByDescending(c => c.ShiftMinutes)
            .Take(MaxWeakSlots)
            .ToList();

        // ── מגמה לפי שבוע או חודש ────────────────────────────────────────────
        DateTime BucketOf(DateTime d) => weekly
            ? DateTimeHelpers.AsUtc(d.Date.AddDays(-(int)d.DayOfWeek))
            : DateTimeHelpers.AsUtc(new DateTime(d.Year, d.Month, 1));

        var trend = new SortedDictionary<DateTime, TrendTotals>();
        for (var d = first.Date; d <= last.Date; d = d.AddDays(1))
            trend.TryAdd(BucketOf(d), new TrendTotals()); // גם שבוע או חודש בלי נתונים מופיע, כדי שהגרף לא ידלג
        foreach (var s in shifts)
            trend[BucketOf(s.Date)].ShiftMinutes += Minutes(s.EndTime - s.StartTime);
        foreach (var a in apps)
        {
            var t = trend[BucketOf(a.StartTime)];
            if (IsActive(a)) { t.Appointments++; t.BookedMinutes += a.DurationMinutes; }
            else t.Cancelled++;
        }

        // ── לקוחות ───────────────────────────────────────────────────────────
        var clientIds = active.Select(a => a.ClientId).Distinct().ToList();
        var returningCount = clientIds.Count(returningClients.Contains);

        var summary = new StatsSummary(
            Appointments: active.Count,
            Cancelled: apps.Count - active.Count,
            ShiftMinutes: shifts.Sum(s => Minutes(s.EndTime - s.StartTime)),
            BookedMinutes: active.Sum(a => a.DurationMinutes),
            UniqueClients: clientIds.Count);

        return new AdminStatsResponse(
            first, last, summary, heatmap,
            weekly ? "week" : "month",
            trend.Select(t => new TrendPoint(t.Key, t.Value.Appointments, t.Value.Cancelled, t.Value.ShiftMinutes, t.Value.BookedMinutes)).ToList(),
            new ClientMix(New: clientIds.Count - returningCount, Returning: returningCount),
            weakSlots);
    }

    private static bool IsActive(Appointment a) => a.Status != AppointmentStatus.Cancelled;

    private static double Occupancy(HeatmapCell c) =>
        c.ShiftMinutes == 0 ? 1 : (double)c.BookedMinutes / c.ShiftMinutes;

    private static int Minutes(TimeSpan span) => (int)Math.Round(span.TotalMinutes);

    /// <summary>
    /// מחלק את הזמן start–end לשעות עגולות ומוסיף את הדקות לתא של כל שעה.
    /// לדוגמה 09:30–11:15 → 30 דקות ל-9, 60 ל-10, 15 ל-11.
    /// </summary>
    private static void AddByHour(Dictionary<(int, int), Totals> cells, DateTime start, DateTime end, bool isShift)
    {
        var t = start;
        while (t < end)
        {
            var hourEnd = t.Date.AddHours(t.Hour + 1);
            var segEnd = hourEnd < end ? hourEnd : end;
            var key = ((int)t.DayOfWeek, t.Hour);
            if (!cells.TryGetValue(key, out var totals))
                cells[key] = totals = new Totals();
            var minutes = Minutes(segEnd - t);
            if (isShift) totals.ShiftMinutes += minutes;
            else totals.BookedMinutes += minutes;
            t = segEnd;
        }
    }

    private sealed class Totals
    {
        public int ShiftMinutes, BookedMinutes;
    }

    private sealed class TrendTotals
    {
        public int Appointments, Cancelled, ShiftMinutes, BookedMinutes;
    }
}
