// =====================================
// קובץ: AvailabilityService.cs
// שכבה: Application → Services
// תפקיד: הלב האלגוריתמי של המערכת - חישוב זמינות תורים.
//         מכיל שני אלגוריתמים מרכזיים:
//         1. CalculateFreeBlocks: מחשב חלונות זמן פנויים (מפחית תורים ממשמרות)
//         2. CalculateMergedBusyBlocks: מאחד תורים חופפים לגושים תפוסים
//         כמו גם פונקציות שמשתמשות בהם לצרכים שונים.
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

/// <summary>
/// מימוש שירות חישוב זמינות.
/// unitOfWork = גישה לנתוני משמרות, תורים והגדרות מבסיס הנתונים.
/// cache = SystemSettings נשמרות בזיכרון לשעה כדי להפחית שאילתות DB חוזרות.
/// </summary>
public class AvailabilityService(IUnitOfWork unitOfWork, IMemoryCache cache) : IAvailabilityService
{
    private const string SettingsCacheKey = "SystemSettings";
    private static readonly TimeSpan SettingsCacheDuration = TimeSpan.FromHours(1);

    private async Task<SystemSettings?> GetCachedSettingsAsync()
    {
        if (!cache.TryGetValue(SettingsCacheKey, out SystemSettings? settings))
        {
            settings = await unitOfWork.Settings.GetSettingsAsync();
            if (settings != null)
                cache.Set(SettingsCacheKey, settings, SettingsCacheDuration);
        }
        return settings;
    }

    /// <summary>כמה ימים קדימה מחפשים "השעה הקרובה ביותר" כשאין מקום בשבוע (8 שבועות).</summary>
    private const int NextAvailableLookaheadDays = 56;

    /// <summary>
    /// מחזיר לשבוע שלם (ראשון עד שבת) את שעות ההתחלה שאפשר לקבוע בהן תור באורך durationMinutes.
    /// שתי שאילתות לכל השבוע (משמרות + תורים). כשאין אף שעה בשבוע מחפש גם את
    /// השעה הקרובה ביותר בשבועות הבאים ואת המשך הארוך ביותר שכן נכנס השבוע.
    /// ignoreBookingCutoff = מנהלת: ימים שהרישום אליהם כבר נסגר ללקוחות עדיין פתוחים לה.
    /// includePrivateShifts = מנהלת: גם המשמרות הפרטיות נחשבות.
    /// </summary>
    public async Task<Result<WeekStartTimesResponse>> GetWeekStartTimesAsync(DateTime weekStart, int durationMinutes, bool ignoreBookingCutoff = false, bool includePrivateShifts = false)
    {
        if (!BookingRules.IsValidDuration(durationMinutes))
            return Result.Failure<WeekStartTimesResponse>(InvalidDuration);

        var settings = await GetCachedSettingsAsync();
        if (settings == null)
            return Result.Failure<WeekStartTimesResponse>(Error.NotFound("Settings.NotFound", "הגדרות מערכת לא נמצאו"));

        // נרמול ליום ראשון של אותו שבוע
        var sunday = DateTimeHelpers.AsUtc(weekStart.Date.AddDays(-(int)weekStart.DayOfWeek));

        // שעון ישראל, כמו שעות התורים - אותו "עכשיו" שבדיקת ההזמנה משתמשת בו.
        var now = IsraelClock.Now;

        var (shifts, apps) = await LoadRangeAsync(sunday, 7, includePrivateShifts);
        var days = BuildDays(sunday, 7, shifts, apps, settings, durationMinutes, now, ignoreBookingCutoff);

        DateTime? nextAvailable = null;
        int? maxDurationThisWeek = null;

        if (days.All(d => d.Times.Count == 0))
        {
            maxDurationThisWeek = FindLongestDurationWithStart(sunday, 7, shifts, apps, settings, durationMinutes, now, ignoreBookingCutoff);

            var searchFrom = sunday.AddDays(7);
            var today = DateTimeHelpers.AsUtc(now.Date);
            if (searchFrom < today) searchFrom = today;

            var (futureShifts, futureApps) = await LoadRangeAsync(searchFrom, NextAvailableLookaheadDays, includePrivateShifts);
            nextAvailable = BuildDays(searchFrom, NextAvailableLookaheadDays, futureShifts, futureApps, settings, durationMinutes, now, ignoreBookingCutoff)
                .SelectMany(d => d.Times)
                .Select(t => (DateTime?)t.Start)
                .FirstOrDefault();
        }

        return Result.Success(new WeekStartTimesResponse(
            sunday,
            durationMinutes,
            settings.MorningMaxDuration,
            settings.EveningMaxDuration,
            settings.EveningStartTime,
            settings.LateBookingCutoffHour,
            days,
            nextAvailable,
            maxDurationThisWeek));
    }

    /// <summary>הטווח הארוך ביותר שאפשר לבקש בבת אחת: לוח חודש מלא הוא עד 6 שבועות (42 ימים).</summary>
    public const int MaxRangeDays = 42;

    /// <summary>שגיאה: משך תור מחוץ לטווח או לא בקפיצות הנכונות. הערכים נשלחים ב-params לתרגום בלקוח</summary>
    private static readonly Error InvalidDuration = Error.Validation(
        "Duration.Invalid",
        $"משך התור חייב להיות בין {BookingRules.MinDuration} ל-{BookingRules.MaxDuration} דקות, בקפיצות של {BookingRules.DurationStep}.",
        new Dictionary<string, object> { ["min"] = BookingRules.MinDuration, ["max"] = BookingRules.MaxDuration, ["step"] = BookingRules.DurationStep });

    /// <summary>שגיאה: טווח תאריכים לא תקין</summary>
    private static readonly Error InvalidRange = Error.Validation(
        "Range.Invalid",
        $"הטווח חייב להיות בין יום אחד ל-{MaxRangeDays} ימים, ותאריך הסיום לא יכול להיות לפני תאריך ההתחלה.",
        new Dictionary<string, object> { ["maxDays"] = MaxRangeDays });

    /// <summary>
    /// לכל יום בטווח: מצב ומספר השעות הפנויות למשך המבוקש - ללוח החודשי.
    /// שתי שאילתות לכל הטווח, ואותו חישוב בדיוק כמו בלוח השבועי (BuildDays).
    /// </summary>
    public async Task<Result<List<DayAvailability>>> GetRangeAvailabilityAsync(DateTime from, DateTime to, int durationMinutes, bool ignoreBookingCutoff = false, bool includePrivateShifts = false)
    {
        if (!BookingRules.IsValidDuration(durationMinutes))
            return Result.Failure<List<DayAvailability>>(InvalidDuration);

        var first = DateTimeHelpers.AsUtc(from.Date);
        var dayCount = (int)(to.Date - from.Date).TotalDays + 1;
        if (dayCount < 1 || dayCount > MaxRangeDays)
            return Result.Failure<List<DayAvailability>>(InvalidRange);

        var settings = await GetCachedSettingsAsync();
        if (settings == null)
            return Result.Failure<List<DayAvailability>>(Error.NotFound("Settings.NotFound", "הגדרות מערכת לא נמצאו"));

        var (shifts, apps) = await LoadRangeAsync(first, dayCount, includePrivateShifts);
        var days = BuildDays(first, dayCount, shifts, apps, settings, durationMinutes, IsraelClock.Now, ignoreBookingCutoff)
            .Select(d => new DayAvailability(d.Date, d.Status, d.Times.Count))
            .ToList();

        return Result.Success(days);
    }

    /// <summary>
    /// לכל יום בטווח: דקות משמרת, דקות תפוסות ומספר תורים – למפת העומס ביומן המנהלת.
    /// שתי שאילתות לכל הטווח, עד MaxRangeDays ימים.
    /// </summary>
    public async Task<Result<List<DayLoad>>> GetDayLoadAsync(DateTime from, DateTime to)
    {
        var first = DateTimeHelpers.AsUtc(from.Date);
        var dayCount = (int)(to.Date - from.Date).TotalDays + 1;
        if (dayCount < 1 || dayCount > MaxRangeDays)
            return Result.Failure<List<DayLoad>>(InvalidRange);

        var (shifts, apps) = await LoadRangeAsync(first, dayCount, includePrivateShifts: true); // יומן המנהלת: כל המשמרות
        var shiftsByDay = shifts.GroupBy(s => s.Date.Date).ToDictionary(g => g.Key, g => g.ToList());
        var appsByDay = apps.GroupBy(a => a.StartTime.Date).ToDictionary(g => g.Key, g => g.ToList());

        var days = new List<DayLoad>(dayCount);
        for (int i = 0; i < dayCount; i++)
        {
            var date = first.Date.AddDays(i);
            var dayShifts = shiftsByDay.GetValueOrDefault(date) ?? [];
            var dayApps = appsByDay.GetValueOrDefault(date) ?? [];
            days.Add(new DayLoad(
                DateTimeHelpers.AsUtc(date),
                (int)dayShifts.Sum(s => (s.EndTime - s.StartTime).TotalMinutes),
                dayApps.Sum(a => a.DurationMinutes),
                dayApps.Count));
        }
        return Result.Success(days);
    }

    /// <summary>
    /// השעות הפנויות הקרובות מעכשיו: השעה הראשונה בכל אחד מ-count הימים הקרובים שיש בהם מקום.
    /// למנהלת בשיחת טלפון ("יש לי מחר ב-10:30, או ביום ג' ב-20:00"). מחפש עד 8 שבועות קדימה.
    /// </summary>
    public async Task<Result<List<StartTimeOption>>> GetNextStartTimesAsync(int durationMinutes, int count, bool ignoreBookingCutoff = false, bool includePrivateShifts = false)
    {
        if (!BookingRules.IsValidDuration(durationMinutes))
            return Result.Failure<List<StartTimeOption>>(InvalidDuration);
        if (count < 1 || count > 10)
            return Result.Failure<List<StartTimeOption>>(Error.Validation("Count.Invalid", "אפשר לבקש בין שעה אחת ל-10 שעות."));

        var settings = await GetCachedSettingsAsync();
        if (settings == null)
            return Result.Failure<List<StartTimeOption>>(Error.NotFound("Settings.NotFound", "הגדרות מערכת לא נמצאו"));

        var now = IsraelClock.Now;
        var today = DateTimeHelpers.AsUtc(now.Date);
        var (shifts, apps) = await LoadRangeAsync(today, NextAvailableLookaheadDays, includePrivateShifts);

        var times = BuildDays(today, NextAvailableLookaheadDays, shifts, apps, settings, durationMinutes, now, ignoreBookingCutoff)
            .Where(d => d.Times.Count > 0)
            .Take(count)
            .Select(d => d.Times[0])
            .ToList();

        return Result.Success(times);
    }

    /// <summary>
    /// שאילתה אחת למשמרות ואחת לתורים עבור טווח של dayCount ימים מ-from.
    /// includePrivateShifts=false (לקוחות) מסנן את המשמרות הפרטיות.
    /// </summary>
    private async Task<(List<WorkShift> Shifts, List<Appointment> Apps)> LoadRangeAsync(DateTime from, int dayCount, bool includePrivateShifts)
    {
        var lastDay = from.AddDays(dayCount - 1);
        var shifts = BookingRules.BookableShifts(await unitOfWork.Shifts.GetByDateRangeAsync(from, lastDay), includePrivateShifts);
        // תורים מתחילים תמיד בכפולות של 5 דקות, ולכן 23:59 מכסה את כל היום האחרון
        var apps = await unitOfWork.Appointments.GetByDateRangeAsync(from, lastDay.AddHours(23).AddMinutes(59));
        return (shifts, apps.Where(a => a.Status == AppointmentStatus.Scheduled).ToList());
    }

    /// <summary>בונה את ימי הטווח מתוך נתונים שכבר נשלפו (ללא גישה לבסיס הנתונים).</summary>
    public List<DayStartTimes> BuildDays(
        DateTime from, int dayCount,
        IEnumerable<WorkShift> shifts, IEnumerable<Appointment> apps,
        SystemSettings settings, int durationMinutes, DateTime now, bool ignoreBookingCutoff = false)
    {
        // קיבוץ לפי יום - בדיוק כמו השליפה היומית שבדיקת ההזמנה עושה
        var shiftsByDay = shifts.GroupBy(s => s.Date.Date).ToDictionary(g => g.Key, g => g.ToList());
        var appsByDay = apps.GroupBy(a => a.StartTime.Date).ToDictionary(g => g.Key, g => g.ToList());

        var days = new List<DayStartTimes>(dayCount);
        for (int i = 0; i < dayCount; i++)
        {
            var date = from.Date.AddDays(i);
            days.Add(BuildDayStartTimes(
                DateTimeHelpers.AsUtc(date),
                shiftsByDay.GetValueOrDefault(date) ?? [],
                appsByDay.GetValueOrDefault(date) ?? [],
                settings, durationMinutes, now, ignoreBookingCutoff));
        }
        return days;
    }

    /// <summary>
    /// מחשב יום אחד: מצב, שעות התחלה חוקיות, ודגלי חריגה ממקסימום בוקר/ערב.
    /// כל שעה ברשימה עוברת את אותם כללים שבדיקת ההזמנה בודקת (BookingRules).
    /// מוצגות השעות המומלצות (צמודות לתחילת/סוף רווח) וכל רבע שעה עגול.
    /// </summary>
    public DayStartTimes BuildDayStartTimes(
        DateTime date,
        IReadOnlyCollection<WorkShift> dayShifts,
        IReadOnlyCollection<Appointment> dayApps,
        SystemSettings settings, int durationMinutes, DateTime now, bool ignoreBookingCutoff = false)
    {
        DayStartTimes Day(DayBookingStatus status, List<StartTimeOption>? times = null, bool morningExceeds = false, bool eveningExceeds = false) =>
            new(date, status, times ?? [], morningExceeds, eveningExceeds);

        if (date.Date < now.Date) return Day(DayBookingStatus.Past);
        if (BookingRules.IsWeekend(date)) return Day(DayBookingStatus.Weekend);
        if (!ignoreBookingCutoff && BookingRules.IsBookingClosed(date, now, settings)) return Day(DayBookingStatus.BookingClosed);
        if (dayShifts.Count == 0) return Day(DayBookingStatus.NoShifts);

        bool hasMorning = dayShifts.Any(s => s.StartTime < settings.EveningStartTime);
        bool hasEvening = dayShifts.Any(s => s.EndTime > settings.EveningStartTime);
        bool morningExceeds = hasMorning && durationMinutes > settings.MorningMaxDuration;
        bool eveningExceeds = hasEvening && durationMinutes > settings.EveningMaxDuration;

        var freeBlocks = CalculateFreeBlocks(dayShifts, dayApps, settings);
        var notBefore = DateTimeHelpers.RoundUpTo5Minutes(now);
        var totalNeeded = durationMinutes + settings.BufferTime;
        var times = new List<StartTimeOption>();

        foreach (var block in freeBlocks)
        {
            var earliest = DateTimeHelpers.RoundUpTo5Minutes(block.Start < notBefore ? notBefore : block.Start);
            earliest = DateTime.SpecifyKind(earliest, block.Start.Kind);
            var latest = block.End.AddMinutes(-totalNeeded); // התחלה שמסיימת בדיוק בסוף הרווח

            for (var t = earliest; t <= latest; t = t.AddMinutes(BookingRules.DurationStep))
            {
                if (durationMinutes > BookingRules.MaxDurationAt(t.TimeOfDay, settings)) continue;
                if (!BookingRules.CheckSlotFit(freeBlocks, t, durationMinutes, settings).IsSuccess) continue;

                bool isRecommended = t == block.Start || t == latest;
                if (!isRecommended && t.Minute % 15 != 0) continue;

                var part = BookingRules.IsEvening(t.TimeOfDay, settings) ? DayPart.Evening : DayPart.Morning;
                times.Add(new StartTimeOption(t, part, isRecommended));
            }
        }

        return Day(times.Count > 0 ? DayBookingStatus.Open : DayBookingStatus.Full, times, morningExceeds, eveningExceeds);
    }

    /// <summary>המשך הארוך ביותר שקצר מ-requestedDuration ויש לו לפחות שעה אחת בטווח, או null.</summary>
    private int? FindLongestDurationWithStart(
        DateTime from, int dayCount,
        List<WorkShift> shifts, List<Appointment> apps,
        SystemSettings settings, int requestedDuration, DateTime now, bool ignoreBookingCutoff)
    {
        for (int d = requestedDuration - BookingRules.DurationStep; d >= BookingRules.MinDuration; d -= BookingRules.DurationStep)
        {
            if (BuildDays(from, dayCount, shifts, apps, settings, d, now, ignoreBookingCutoff).Any(day => day.Times.Count > 0))
                return d;
        }
        return null;
    }

    /// <summary>
    /// מחשב ומחזיר את כל חלונות הזמן הפנויים עבור תאריך ספציפי.
    /// לימים שעברו מוצגים כל הבלוקים; להיום ועתיד מסננים לפי הזמן הנוכחי.
    /// </summary>
    public async Task<Result<AvailableSlotsResponse>> GetAvailableSlotsAsync(DateTime date)
    {
        // שליפת הנתונים הדרושים לחישוב. נקודת קצה פתוחה לכולם – בלי משמרות פרטיות
        var shifts = BookingRules.BookableShifts(await unitOfWork.Shifts.GetSortedShiftsByDateAsync(date), includePrivate: false);
        var apps = await unitOfWork.Appointments.GetActiveAppointmentsByDateAsync(date);
        var settings = await GetCachedSettingsAsync();

        if (settings == null)
            return Result.Failure<AvailableSlotsResponse>(Error.NotFound("Settings.NotFound", "הגדרות מערכת לא נמצאו"));

        var blockDtos = BuildFreeBlockDtos(date, shifts, apps, settings, IsraelClock.Now);
        return Result.Success(new AvailableSlotsResponse(date, blockDtos));
    }

    /// <summary>
    /// החלונות הפנויים ביום אחד כ-DTOs, עם המשכים המותרים בכל חלון.
    /// מקור אמת אחד ל-available-slots ול-admin-week.
    /// </summary>
    private List<TimeBlockDto> BuildFreeBlockDtos(DateTime date, IEnumerable<WorkShift> shifts, IEnumerable<Appointment> apps, SystemSettings settings, DateTime now)
    {
        // לימים שעברו אין סינון (DateTime.MinValue = בלי סף); להיום ועתיד מסננים לפי הזמן הנוכחי
        bool isPastDate = date.Date < now.Date;
        var notBefore = isPastDate ? DateTime.MinValue : DateTimeHelpers.RoundUpTo5Minutes(now);

        // חישוב בלוקים פנויים (מסנן בלוקים שמסתיימים לפני notBefore)
        var freeBlocks = CalculateFreeBlocks(shifts, apps, settings, notBefore: notBefore);

        // המרת הבלוקים ל-DTOs עם מידע על משכים מותרים לכל בלוק
        return freeBlocks
            .Select(b =>
            {
                // תחילת אפקטיבית: אם הבלוק מתחיל לפני notBefore – נתחיל מ-notBefore
                var effectiveStart = b.Start < notBefore ? notBefore : b.Start;
                int effectiveDuration = (int)(b.End - effectiveStart).TotalMinutes; // משך בפועל

                // קביעת מקסימום לפי שעה ביום
                int maxAllowed = BookingRules.MaxDurationAt(effectiveStart.TimeOfDay, settings);

                // בניית רשימת משכים חוקיים (כפולות של 5 שמשאירות Gap מספיק)
                var validDurations = new List<int>();
                for (int dur = 5; dur <= maxAllowed; dur += 5) // מ-5 עד maxAllowed בקפיצות של 5
                {
                    int totalNeeded = dur + settings.BufferTime; // סך הזמן הנדרש
                    if (totalNeeded > effectiveDuration) break;  // הבלוק קצר מדי - הפסק

                    int gap = effectiveDuration - totalNeeded; // הזמן שנשאר אחרי התור
                    // מותר: Gap=0 (מנצלים הכל) או Gap>=MinGapSize (חור מספיק גדול)
                    if (gap == 0 || gap >= settings.MinGapSize)
                        validDurations.Add(dur);
                }

                // יצירת DTO עם כל המידע
                return new TimeBlockDto(effectiveStart, b.End, true)
                {
                    MaxAllowedDuration = Math.Min(maxAllowed, effectiveDuration), // מינימום בין השניים
                    ValidDurations = validDurations
                };
            }).ToList();

    }

    /// <summary>
    /// לכל יום בטווח: המשמרות והחלונות הפנויים – ליומן המנהלת, בשתי שאילתות לכל הטווח (עד MaxRangeDays ימים).
    /// </summary>
    public async Task<Result<List<AdminDay>>> GetAdminDaysAsync(DateTime from, DateTime to)
    {
        var first = DateTimeHelpers.AsUtc(from.Date);
        var dayCount = (int)(to.Date - from.Date).TotalDays + 1;
        if (dayCount < 1 || dayCount > MaxRangeDays)
            return Result.Failure<List<AdminDay>>(InvalidRange);

        var settings = await GetCachedSettingsAsync();
        if (settings == null)
            return Result.Failure<List<AdminDay>>(Error.NotFound("Settings.NotFound", "הגדרות מערכת לא נמצאו"));

        var (shifts, apps) = await LoadRangeAsync(first, dayCount, includePrivateShifts: true); // יומן המנהלת: כל המשמרות
        return Result.Success(BuildAdminDays(first, dayCount, shifts, apps, settings, IsraelClock.Now));
    }

    /// <summary>החלק הטהור של GetAdminDaysAsync (בלי מסד נתונים) – לבדיקות.</summary>
    public List<AdminDay> BuildAdminDays(DateTime first, int dayCount, List<WorkShift> shifts, List<Appointment> apps, SystemSettings settings, DateTime now)
    {
        var shiftsByDay = shifts.GroupBy(s => s.Date.Date).ToDictionary(g => g.Key, g => g.OrderBy(s => s.StartTime).ToList());
        var appsByDay = apps.GroupBy(a => a.StartTime.Date).ToDictionary(g => g.Key, g => g.ToList());

        var days = new List<AdminDay>(dayCount);
        for (int i = 0; i < dayCount; i++)
        {
            var date = DateTimeHelpers.AsUtc(first.Date.AddDays(i));
            var dayShifts = shiftsByDay.GetValueOrDefault(date.Date) ?? [];
            var dayApps = appsByDay.GetValueOrDefault(date.Date) ?? [];
            // משמרות רגילות ופרטיות מחושבות בנפרד, כדי שמשמרת פרטית צמודה למשמרת רגילה
            // לא תתאחד איתה לבלוק פנוי אחד – וכל בלוק יידע אם הוא פרטי.
            var publicBlocks = BuildFreeBlockDtos(date, dayShifts.Where(s => !s.IsPrivate), dayApps, settings, now);
            var privateBlocks = BuildFreeBlockDtos(date, dayShifts.Where(s => s.IsPrivate), dayApps, settings, now);
            privateBlocks.ForEach(b => b.IsPrivate = true);

            days.Add(new AdminDay(
                date,
                dayShifts.Select(s => new WorkShiftResponse(s.Id, s.Date, s.StartTime, s.EndTime, s.IsPrivate)).ToList(),
                publicBlocks.Concat(privateBlocks).OrderBy(b => b.Start).ToList()));
        }
        return days;
    }

    /// <summary>
    /// מחשב אפשרויות שיבוץ עבור בלוק פנוי ספציפי שהמשתמש לחץ עליו.
    /// </summary>
    public async Task<Result<PlacementOptionsResponse>> GetPlacementOptionsForBlockAsync(
        DateTime date,
        int durationMinutes,
        TimeSpan selectedBlockStart) // שעת ההתחלה של הבלוק שנבחר, כפי שהוצגה ללקוחה מקריאת available-slots קודמת
    {
        // שלב 1: שליפת הגדרות ונתונים גולמיים
        var settings = await GetCachedSettingsAsync();
        if (settings == null)
            return Result.Failure<PlacementOptionsResponse>(Error.NotFound("Settings.NotFound", "הגדרות מערכת לא נמצאו"));

        // נקודת קצה של לקוחות – בלי משמרות פרטיות
        var shifts = BookingRules.BookableShifts(await unitOfWork.Shifts.GetSortedShiftsByDateAsync(date), includePrivate: false);
        var apps = await unitOfWork.Appointments.GetActiveAppointmentsByDateAsync(date);

        // שלב 2: חישוב בלוקים פנויים גולמיים (ללא סינון "מעכשיו") - כדי שההשוואה לפי selectedBlockStart
        // תהיה יציבה גם אם עברו כמה דקות בין הצגת הבלוק ללקוחה לבין הבחירה שלה במשך הטיפול.
        var rawFreeBlocks = CalculateFreeBlocks(shifts, apps, settings);

        var buffer = settings.BufferTime;
        var minGap = settings.MinGapSize;
        var totalNeeded = durationMinutes + buffer;

        // שלב 3: מציאת הבלוק הגולמי שמכיל את הזמן שנבחר.
        // selectedBlockStart שהתקבל מהלקוחה עשוי להיות כבר "נחתך" לזמן הנוכחי מקריאה קודמת
        // ל-available-slots (לדוגמה: משמרת שמתחילה 20:00 אבל הוצגה כבלוק המתחיל ב-23:00 כי זה
        // הזמן הנוכחי). לכן במקום להשוות שוויון מדויק לתחילת הבלוק הגולמי (שעלול להיות מוקדם
        // יותר), בודקים שהזמן שנבחר נופל בתוך טווח הבלוק הגולמי - זה גם יציב מול "קפיצת" הזמן
        // ל-5 הדקות הבאות בין שתי הקריאות, וגם מטפל נכון בבלוקים שחוצים חצות.
        var selectedPointInTime = date.Date.Add(selectedBlockStart);
        var rawBlock = rawFreeBlocks.FirstOrDefault(b => selectedPointInTime >= b.Start && selectedPointInTime < b.End);

        if (rawBlock == null)
            return Result.Failure<PlacementOptionsResponse>(Error.NotFound("Block.NotFound", "הבלוק הנבחר כבר אינו פנוי במערכת"));

        // שלב 4: הצמדת תחילת הבלוק לזמן הנוכחי אם צריך (כמו ב-GetAvailableSlotsAsync)
        bool isPastDate = date.Date < IsraelClock.Now.Date;
        var notBefore = isPastDate ? DateTime.MinValue : DateTimeHelpers.RoundUpTo5Minutes(IsraelClock.Now);
        var effectiveStart = rawBlock.Start < notBefore ? notBefore : rawBlock.Start;

        if (effectiveStart >= rawBlock.End)
            return Result.Failure<PlacementOptionsResponse>(Error.NotFound("Block.NotFound", "הבלוק הנבחר כבר אינו פנוי במערכת"));

        var block = rawBlock with { Start = effectiveStart };
        var blockDurationMinutes = (block.End - block.Start).TotalMinutes;

        // בדיקה: האם הבלוק מסוגל להכיל את התור?
        if (blockDurationMinutes < totalNeeded)
            return Result.Failure<PlacementOptionsResponse>(Error.Validation("Block.TooShort", "הבלוק קצר מדי למשך הטיפול שנבחר"));

        // שלב 5: חישוב אפשרויות שיבוץ
        var stickToStart = block.Start.TimeOfDay; // הצמדה להתחלה

        // הצמדה לסוף: שעת התחלה שגורמת לסיום בדיוק בסוף הבלוק
        var stickToEnd = block.End.Subtract(TimeSpan.FromMinutes(totalNeeded)).TimeOfDay;

        List<TimeRangeDto> otherRanges = [];

        // חישוב טווח "אמצע" אם יש מקום לשני מרווחים מינימליים
        if (blockDurationMinutes >= totalNeeded + (2 * minGap))
        {
            otherRanges.Add(new TimeRangeDto(
                block.Start.Add(TimeSpan.FromMinutes(minGap)).TimeOfDay,
                block.End.Subtract(TimeSpan.FromMinutes(totalNeeded + minGap)).TimeOfDay
            ));
        }

        // בניית התגובה עבור הבלוק הבודד
        var placementOption = new BlockPlacementOptions(
            block.Start.TimeOfDay,
            block.End.TimeOfDay,
            stickToStart,
            stickToEnd,
            otherRanges
        );

        return Result.Success(new PlacementOptionsResponse(new List<BlockPlacementOptions> { placementOption }));
    }

    /// <summary>
    /// מחשב את חלונות הזמן הפנויים מתוך רשימת משמרות ותורים קיימים.
    /// זהו האלגוריתם המרכזי של המערכת.
    ///
    /// שלבי האלגוריתם:
    ///   שלב א' - איחוד משמרות: ממיין ומחבר משמרות חופפות לגושי עבודה.
    ///   שלב ב' - הכנת תורים: מוסיף באפר לכל תור.
    ///   שלב ג' - חיתוך: מפחית תורים תפוסים מגושי העבודה.
    /// </summary>
    public List<TimeBlock> CalculateFreeBlocks(
        IEnumerable<WorkShift> shifts,
        IEnumerable<Appointment> apps,
        SystemSettings settings,
        DateTime? notBefore = null) // DateTime? = nullable DateTime (null = אין סינון)
    {
        // ===== שלב א': איחוד משמרות =====

        // מיון המשמרות לפי שעת התחלה
        var sortedShifts = shifts.OrderBy(s => s.StartTime).ToList();
        if (sortedShifts.Count == 0) return []; // אם אין משמרות - אין זמן פנוי

        // אתחול עם המשמרת הראשונה
        var currentWork = new TimeBlock(
            sortedShifts[0].Date.Add(sortedShifts[0].StartTime), // המרת TimeSpan+Date ל-DateTime
            sortedShifts[0].Date.Add(sortedShifts[0].EndTime)
        );

        List<TimeBlock> workBlocks = [];

        // מעבר על שאר המשמרות ואיחוד חופפות
        for (int i = 1; i < sortedShifts.Count; i++)
        {
            var nextStart = sortedShifts[i].Date.Add(sortedShifts[i].StartTime);
            var nextEnd = sortedShifts[i].Date.Add(sortedShifts[i].EndTime);

            if (nextStart <= currentWork.End) // יש חפיפה (הבאה מתחילה לפני שהנוכחית נגמרת)
            {
                // מיזוג: הארך את הבלוק הנוכחי אם הבא מסתיים מאוחר יותר
                // "with" expression = יצירת עותק של record עם שינוי שדה אחד
                currentWork = currentWork with { End = nextEnd > currentWork.End ? nextEnd : currentWork.End };
            }
            else
            {
                // אין חפיפה - שמור את הנוכחי והתחל חדש
                workBlocks.Add(currentWork);
                currentWork = new TimeBlock(nextStart, nextEnd);
            }
        }
        workBlocks.Add(currentWork); // הוספת הבלוק האחרון

        // ===== שלב ב': הכנת תורים תפוסים =====

        // המרת תורים לבלוקי זמן תפוסים כולל באפר
        var taken = apps.Select(a => new TimeBlock(
            a.StartTime,                                              // התחלת הבלוק = התחלת התור
            a.StartTime.AddMinutes(a.DurationMinutes + settings.BufferTime) // סוף = סוף תור + באפר
        )).OrderBy(t => t.Start).ToList(); // מיון הכרחי לאלגוריתם

        // ===== שלב ג': חיתוך תורים מגושי עבודה — O(W+T) במקום O(W*T) =====
        // workBlocks ו-taken כבר ממוינים לפי Start.
        // שני מצביעים מתקדמים קדימה — כל בלוק נסרק פעם אחת בלבד.

        List<TimeBlock> freeBlocks = [];
        int takenStart = 0; // מצביע גלובלי: דלג על taken שסיימו לפני work הנוכחי

        foreach (var work in workBlocks)
        {
            // דלג על taken שמסתיימים לפני תחילת גוש העבודה הנוכחי
            while (takenStart < taken.Count && taken[takenStart].End <= work.Start)
                takenStart++;

            DateTime pointer = work.Start;
            int j = takenStart; // מצביע מקומי: מתקדם רק בתוך גוש זה

            while (j < taken.Count && taken[j].Start < work.End)
            {
                var t = taken[j];
                if (t.Start > pointer)
                    freeBlocks.Add(new TimeBlock(pointer, t.Start));
                pointer = t.End > pointer ? t.End : pointer;
                j++;
            }

            if (pointer < work.End)
                freeBlocks.Add(new TimeBlock(pointer, work.End));
        }

        // סינון לפי "notBefore" - הסרת בלוקים שמסתיימים לפני הסף
        if (notBefore.HasValue)
            freeBlocks = freeBlocks.Where(b => b.End > notBefore.Value).ToList();

        return freeBlocks;
    }

    /// <summary>
    /// מחשב ומאחד בלוקי זמן תפוסים לתצוגת לקוח.
    /// מחבר תורים חופפים (כולל הבאפר) לגוש אחד רציף.
    /// </summary>
    public List<TimeBlock> CalculateMergedBusyBlocks(IEnumerable<Appointment> apps, SystemSettings settings)
    {
        // שלב 1: המרת תורים פעילים לבלוקי זמן תפוסים כולל באפר, ומיון
        var sortedBusyBlocks = apps
            .Where(a => a.Status == AppointmentStatus.Scheduled) // רק תורים פעילים
            .Select(a => new TimeBlock(
                a.StartTime,
                a.StartTime.AddMinutes(a.DurationMinutes + settings.BufferTime))) // עם באפר
            .OrderBy(b => b.Start) // מיון עולה
            .ToList();

        // אם אין תורים - החזר רשימה ריקה
        if (!sortedBusyBlocks.Any())
            return new List<TimeBlock>();

        // שלב 2: תהליך האיחוד
        var mergedBlocks = new List<TimeBlock>();
        var currentBlock = sortedBusyBlocks[0]; // התחלה עם הראשון

        for (int i = 1; i < sortedBusyBlocks.Count; i++)
        {
            var nextBlock = sortedBusyBlocks[i];

            if (nextBlock.Start <= currentBlock.End) // יש חפיפה
            {
                // מיזוג: הארך את הנוכחי אם הבא מסתיים מאוחר יותר
                currentBlock = currentBlock with
                {
                    End = nextBlock.End > currentBlock.End ? nextBlock.End : currentBlock.End
                };
            }
            else
            {
                // אין חפיפה - שמור את הנוכחי והתחל חדש
                mergedBlocks.Add(currentBlock);
                currentBlock = nextBlock;
            }
        }

        mergedBlocks.Add(currentBlock); // הוספת הבלוק האחרון
        return mergedBlocks;
    }

    /// <summary>
    /// בודק האם חלון זמן ספציפי פנוי לתור.
    /// בודק: 1. האם הסלוט בתוך חלון פנוי? 2. האם לא נוצרים חורים קטנים מדי?
    /// includePrivateShifts = מנהלת: מותר לקבוע גם במשמרת פרטית. לקוחה – רק במשמרות רגילות.
    /// </summary>
    public async Task<Result> IsSlotAvailableAsync(DateTime start, int durationMinutes, bool includePrivateShifts)
    {
        // שליפת נתונים
        var settings = await GetCachedSettingsAsync();
        if (settings == null) return Result.Failure(AppointmentErrors.NotFound);

        var shifts = BookingRules.BookableShifts(await unitOfWork.Shifts.GetSortedShiftsByDateAsync(start.Date), includePrivateShifts);
        var apps = await unitOfWork.Appointments.GetActiveAppointmentsByDateAsync(start.Date);

        // חישוב חלונות פנויים ובדיקה לפי הכלל המשותף (אותו כלל שבונה את רשימת השעות השבועית)
        var freeBlocks = CalculateFreeBlocks(shifts, apps, settings);
        return BookingRules.CheckSlotFit(freeBlocks, start, durationMinutes, settings);
    }
}
