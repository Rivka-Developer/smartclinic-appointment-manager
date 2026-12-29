// =====================================
// קובץ: AvailabilityServiceWeekTests.cs
// שכבה: Tests → Services
// תפקיד: בדיקות לרשימת שעות ההתחלה השבועית (GetWeekStartTimesAsync / BuildDayStartTimes).
//         כולל טסט עקביות: כל שעה שמוצגת ללקוחה עוברת גם את בדיקת ההזמנה (IsSlotAvailableAsync).
// =====================================

using AppointmentManager.Domain.Common;
using AppointmentManager.Application.DTOs;
using AppointmentManager.Application.Helpers;
using AppointmentManager.Application.Services;
using AppointmentManager.Domain;
using AppointmentManager.Domain.Entities;
using AppointmentManager.Domain.Interfaces;
using Microsoft.Extensions.Caching.Memory;
using Moq;

namespace AppointmentManager.Tests.Services;

public class AvailabilityServiceWeekTests
{
    private static readonly AvailabilityService PureSvc = new(null!, null!);

    /// <summary>הגדרות בדיקה: באפר 10, חור מינימלי 15, ערב מ-16:00 עד 40 דקות.</summary>
    private static SystemSettings Settings => new()
    {
        BufferTime = 10,
        MinGapSize = 15,
        MorningMaxDuration = 120,
        EveningMaxDuration = 40,
        EveningStartTime = new TimeSpan(16, 0, 0),
        LateBookingCutoffHour = 23
    };

    // יום שני 1/6/2026, ו"עכשיו" רחוק לפניו - כדי שהיום לא ייחשב עבר או סגור
    private static readonly DateTime Monday = new(2026, 6, 1, 0, 0, 0, DateTimeKind.Utc);
    private static readonly DateTime LongBefore = new(2026, 5, 1, 12, 0, 0);

    private static WorkShift Shift(DateTime date, int startHour, int endHour, int endMinute = 0) =>
        new() { Date = date.Date, StartTime = new TimeSpan(startHour, 0, 0), EndTime = new TimeSpan(endHour, endMinute, 0) };

    private static Appointment App(DateTime start, int duration) =>
        new() { StartTime = start, DurationMinutes = duration, Status = AppointmentStatus.Scheduled };

    /// <summary>יום ראשון עתידי (לפחות שבועיים קדימה), כדי שהטסטים לא יושפעו מהשעה בה הם רצים.</summary>
    private static DateTime FutureSunday()
    {
        var d = IsraelClock.Now.Date.AddDays(14);
        d = d.AddDays(-(int)d.DayOfWeek);
        return DateTime.SpecifyKind(d, DateTimeKind.Utc);
    }

    // ─── BuildDayStartTimes: מצבי יום ─────────────────────────────────────────

    [Fact]
    public void BuildDay_Friday_IsWeekend()
    {
        var friday = Monday.AddDays(4);
        var day = PureSvc.BuildDayStartTimes(friday, [Shift(friday, 9, 12)], [], Settings, 30, LongBefore);
        Assert.Equal(DayBookingStatus.Weekend, day.Status);
        Assert.Empty(day.Times);
    }

    [Fact]
    public void BuildDay_DateBeforeToday_IsPast()
    {
        var day = PureSvc.BuildDayStartTimes(Monday, [Shift(Monday, 9, 12)], [], Settings, 30, Monday.AddDays(1).AddHours(10));
        Assert.Equal(DayBookingStatus.Past, day.Status);
    }

    [Fact]
    public void BuildDay_AfterCutoffOfPreviousDay_IsBookingClosed()
    {
        var sundayAt2300 = Monday.AddDays(-1).AddHours(23);
        var day = PureSvc.BuildDayStartTimes(Monday, [Shift(Monday, 9, 12)], [], Settings, 30, sundayAt2300);
        Assert.Equal(DayBookingStatus.BookingClosed, day.Status);
    }

    [Fact]
    public void BuildDay_AfterCutoff_AdminIgnoresCutoff_IsOpen()
    {
        var sundayAt2300 = Monday.AddDays(-1).AddHours(23);
        var day = PureSvc.BuildDayStartTimes(Monday, [Shift(Monday, 9, 12)], [], Settings, 30, sundayAt2300, ignoreBookingCutoff: true);
        Assert.Equal(DayBookingStatus.Open, day.Status);
        Assert.NotEmpty(day.Times);
    }

    [Fact]
    public void BuildDay_BeforeCutoffOfPreviousDay_IsOpen()
    {
        var sundayAt2255 = Monday.AddDays(-1).AddHours(22).AddMinutes(55);
        var day = PureSvc.BuildDayStartTimes(Monday, [Shift(Monday, 9, 12)], [], Settings, 30, sundayAt2255);
        Assert.Equal(DayBookingStatus.Open, day.Status);
    }

    [Fact]
    public void BuildDay_NoShifts_IsNoShifts()
    {
        var day = PureSvc.BuildDayStartTimes(Monday, [], [], Settings, 30, LongBefore);
        Assert.Equal(DayBookingStatus.NoShifts, day.Status);
    }

    // ─── BuildDayStartTimes: השעות עצמן ───────────────────────────────────────

    /// <summary>
    /// משמרת 09:00–12:00, תור 30 דק' + באפר 10 → התחלה אחרונה 11:20.
    /// מוצגות: 09:00 (מומלצת), כל רבע שעה עד 11:00, ו-11:20 (מומלצת, צמודה לסוף).
    /// 11:15 לא מוצגת: היא משאירה חור של 5 דקות (קטן מ-15).
    /// </summary>
    [Fact]
    public void BuildDay_EmptyMorningShift_ReturnsRecommendedEdgesAndQuarterHours()
    {
        var day = PureSvc.BuildDayStartTimes(Monday, [Shift(Monday, 9, 12)], [], Settings, 30, LongBefore);

        Assert.Equal(DayBookingStatus.Open, day.Status);
        var starts = day.Times.Select(t => t.Start.TimeOfDay).ToList();

        Assert.Equal(new TimeSpan(9, 0, 0), starts.First());
        Assert.Equal(new TimeSpan(11, 20, 0), starts.Last());
        Assert.Contains(new TimeSpan(11, 0, 0), starts);
        Assert.DoesNotContain(new TimeSpan(11, 15, 0), starts);
        Assert.DoesNotContain(new TimeSpan(9, 5, 0), starts); // לא רבע שעה ולא מומלצת
        Assert.Equal(10, starts.Count);

        Assert.True(day.Times.First().IsRecommended);
        Assert.True(day.Times.Last().IsRecommended);
        Assert.False(day.Times.Single(t => t.Start.TimeOfDay == new TimeSpan(10, 0, 0)).IsRecommended);
        Assert.All(day.Times, t => Assert.Equal(DayPart.Morning, t.Part));
    }

    /// <summary>התור הקיים חוסם את השעות שלו ואת הבאפר שאחריו.</summary>
    [Fact]
    public void BuildDay_WithExistingAppointment_SkipsBusyTime()
    {
        var apps = new[] { App(Monday.AddHours(10), 30) }; // תפוס 10:00–10:40 כולל באפר
        var day = PureSvc.BuildDayStartTimes(Monday, [Shift(Monday, 9, 12)], apps, Settings, 20, LongBefore);
        var starts = day.Times.Select(t => t.Start.TimeOfDay).ToList();

        Assert.Contains(new TimeSpan(10, 40, 0), starts);   // צמודה לסוף התור הקיים - מומלצת
        Assert.DoesNotContain(new TimeSpan(10, 15, 0), starts);
        Assert.Contains(new TimeSpan(9, 30, 0), starts);    // 09:30 + 30 = 10:00 בדיוק לפני התור
    }

    /// <summary>משמרת ערב בלבד ותור של 45 דק' (מעל מקסימום הערב 40) → אין שעות, ודגל חריגה בערב.</summary>
    [Fact]
    public void BuildDay_EveningOnly_DurationAboveEveningMax_IsFullWithFlag()
    {
        var day = PureSvc.BuildDayStartTimes(Monday, [Shift(Monday, 17, 20)], [], Settings, 45, LongBefore);

        Assert.Equal(DayBookingStatus.Full, day.Status);
        Assert.Empty(day.Times);
        Assert.True(day.EveningExceedsMax);
        Assert.False(day.MorningExceedsMax);
    }

    /// <summary>משמרת שחוצה את תחילת הערב: שעות ערב מסומנות Evening ונחסמות מעל המקסימום.</summary>
    [Fact]
    public void BuildDay_ShiftCrossingEveningStart_SplitsParts()
    {
        var day = PureSvc.BuildDayStartTimes(Monday, [Shift(Monday, 14, 18)], [], Settings, 30, LongBefore);

        Assert.Contains(day.Times, t => t.Part == DayPart.Morning && t.Start.TimeOfDay < new TimeSpan(16, 0, 0));
        Assert.Contains(day.Times, t => t.Part == DayPart.Evening && t.Start.TimeOfDay >= new TimeSpan(16, 0, 0));

        var longDay = PureSvc.BuildDayStartTimes(Monday, [Shift(Monday, 14, 18)], [], Settings, 60, LongBefore);
        Assert.All(longDay.Times, t => Assert.Equal(DayPart.Morning, t.Part));
        Assert.True(longDay.EveningExceedsMax);
    }

    // ─── GetWeekStartTimesAsync עם בסיס נתונים מדומה ──────────────────────────

    private static AvailabilityService ServiceWith(List<WorkShift> shifts, List<Appointment> apps, SystemSettings settings)
    {
        var shiftRepo = new Mock<IWorkShiftRepository>();
        shiftRepo.Setup(r => r.GetByDateRangeAsync(It.IsAny<DateTime>(), It.IsAny<DateTime>()))
            .ReturnsAsync((DateTime s, DateTime e) => shifts.Where(x => x.Date >= s && x.Date <= e).ToList());
        shiftRepo.Setup(r => r.GetSortedShiftsByDateAsync(It.IsAny<DateTime>()))
            .ReturnsAsync((DateTime d) => shifts.Where(x => x.Date.Date == d.Date).OrderBy(x => x.StartTime).ToList());

        var appRepo = new Mock<IAppointmentRepository>();
        appRepo.Setup(r => r.GetByDateRangeAsync(It.IsAny<DateTime>(), It.IsAny<DateTime>()))
            .ReturnsAsync((DateTime s, DateTime e) => apps.Where(a => a.StartTime >= s && a.StartTime <= e).ToList());
        appRepo.Setup(r => r.GetActiveAppointmentsByDateAsync(It.IsAny<DateTime>()))
            .ReturnsAsync((DateTime d) => apps.Where(a => a.StartTime.Date == d.Date).OrderBy(a => a.StartTime).ToList());

        var settingsRepo = new Mock<ISettingsRepository>();
        settingsRepo.Setup(r => r.GetSettingsAsync()).ReturnsAsync(settings);

        var uow = new Mock<IUnitOfWork>();
        uow.Setup(u => u.Shifts).Returns(shiftRepo.Object);
        uow.Setup(u => u.Appointments).Returns(appRepo.Object);
        uow.Setup(u => u.Settings).Returns(settingsRepo.Object);

        return new AvailabilityService(uow.Object, new MemoryCache(new MemoryCacheOptions()));
    }

    /// <summary>
    /// טסט עקביות: לכל משך, כל שעה שהרשימה השבועית מציגה עוברת את כל בדיקות ההזמנה:
    /// IsSlotAvailableAsync, Appointment.Validate, סופ"ש, שעת סגירה ומקסימום בוקר/ערב.
    /// </summary>
    [Theory]
    [InlineData(5)]
    [InlineData(15)]
    [InlineData(30)]
    [InlineData(40)]
    [InlineData(45)]
    [InlineData(90)]
    [InlineData(120)]
    public async Task WeekStartTimes_EveryListedTime_PassesBookingCheck(int duration)
    {
        var sunday = FutureSunday();
        var settings = Settings;
        var shifts = new List<WorkShift>();
        var apps = new List<Appointment>();

        for (int i = 0; i < 7; i++) // כולל שישי-שבת, שצריכים לצאת בלי שעות
        {
            var day = sunday.AddDays(i);
            shifts.Add(Shift(day, 8, 13));
            shifts.Add(Shift(day, 12, 14, 30));   // חופפת לקודמת
            shifts.Add(Shift(day, 15, 21, 35));   // חוצה את תחילת הערב, סוף לא עגול
            apps.Add(App(day.AddHours(9).AddMinutes(5), 25));
            apps.Add(App(day.AddHours(10).AddMinutes(10), 50));
            apps.Add(App(day.AddHours(17).AddMinutes(20), 15));
        }

        var svc = ServiceWith(shifts, apps, settings);
        var result = await svc.GetWeekStartTimesAsync(sunday.AddDays(3), duration); // יום באמצע השבוע → מנורמל

        Assert.True(result.IsSuccess);
        var week = result.Value;
        Assert.Equal(sunday, week.WeekStart);
        Assert.Equal(7, week.Days.Count);
        Assert.Equal(DayBookingStatus.Weekend, week.Days[5].Status);
        Assert.Equal(DayBookingStatus.Weekend, week.Days[6].Status);

        var allTimes = week.Days.SelectMany(d => d.Times).ToList();
        Assert.NotEmpty(allTimes);

        foreach (var t in allTimes)
        {
            var slot = await svc.IsSlotAvailableAsync(t.Start, duration, includePrivateShifts: false);
            Assert.True(slot.IsSuccess, $"{t.Start:yyyy-MM-dd HH:mm} למשך {duration} נדחתה: {slot.Error?.Code}");

            var app = new Appointment { StartTime = t.Start, DurationMinutes = duration };
            Assert.True(app.Validate().IsSuccess);
            Assert.False(BookingRules.IsWeekend(t.Start));
            Assert.False(BookingRules.IsBookingClosed(t.Start, IsraelClock.Now, settings));
            Assert.True(duration <= BookingRules.MaxDurationAt(t.Start.TimeOfDay, settings));
        }

        // כשיש שעות בשבוע - לא מציעים חלופות
        Assert.Null(week.NextAvailable);
        Assert.Null(week.MaxDurationThisWeek);
    }

    /// <summary>
    /// אין מקום לתור של 60 דק' השבוע (רק רווחים של 40 דק') →
    /// MaxDurationThisWeek = 30 (30 + באפר 10 = 40), ו-NextAvailable = ראשון הבא 09:00.
    /// </summary>
    [Fact]
    public async Task WeekStartTimes_NoRoomThisWeek_SuggestsShorterDurationAndNextSlot()
    {
        var sunday = FutureSunday();
        var shifts = new List<WorkShift>
        {
            Shift(sunday, 9, 9, 40),                // השבוע: רק 40 דקות
            Shift(sunday.AddDays(2), 9, 9, 40),
            Shift(sunday.AddDays(7), 9, 12),        // שבוע הבא: מקום פנוי
        };

        var svc = ServiceWith(shifts, [], Settings);
        var result = await svc.GetWeekStartTimesAsync(sunday, 60);

        Assert.True(result.IsSuccess);
        Assert.All(result.Value.Days, d => Assert.Empty(d.Times));
        Assert.Equal(30, result.Value.MaxDurationThisWeek);
        Assert.Equal(sunday.AddDays(7).AddHours(9), result.Value.NextAvailable);
    }

    [Fact]
    public async Task WeekStartTimes_NothingInLookahead_ReturnsNulls()
    {
        var svc = ServiceWith([], [], Settings);
        var result = await svc.GetWeekStartTimesAsync(FutureSunday(), 30);

        Assert.True(result.IsSuccess);
        Assert.Null(result.Value.NextAvailable);
        Assert.Null(result.Value.MaxDurationThisWeek);
        Assert.All(result.Value.Days.Take(5), d => Assert.Equal(DayBookingStatus.NoShifts, d.Status));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(3)]
    [InlineData(125)]
    [InlineData(-5)]
    public async Task WeekStartTimes_InvalidDuration_Fails(int duration)
    {
        var svc = ServiceWith([], [], Settings);
        var result = await svc.GetWeekStartTimesAsync(FutureSunday(), duration);

        Assert.False(result.IsSuccess);
        Assert.Equal("Duration.Invalid", result.Error.Code);
    }

    // ─── GetRangeAvailabilityAsync: סיכום ללוח החודשי ───────────────────────

    /// <summary>
    /// טסט עקביות: לטווח של שבועיים, מספר השעות הפנויות בכל יום שווה בדיוק
    /// למספר השעות שהלוח השבועי מציג באותו יום, וגם המצב זהה.
    /// </summary>
    [Theory]
    [InlineData(30)]
    [InlineData(45)]
    public async Task RangeAvailability_MatchesWeekStartTimes(int duration)
    {
        var sunday = FutureSunday();
        var shifts = new List<WorkShift>();
        var apps = new List<Appointment>();
        for (int i = 0; i < 14; i++)
        {
            var day = sunday.AddDays(i);
            if (i % 7 == 2) continue;                        // יום שלישי בלי משמרות
            shifts.Add(Shift(day, 9, 13));
            shifts.Add(Shift(day, 18, 21));
            if (i % 7 == 1) apps.Add(App(day.AddHours(9), 230)); // שני: הבוקר מלא
            apps.Add(App(day.AddHours(19), 30));
        }

        var svc = ServiceWith(shifts, apps, Settings);
        var range = await svc.GetRangeAvailabilityAsync(sunday, sunday.AddDays(13), duration);
        Assert.True(range.IsSuccess);
        Assert.Equal(14, range.Value.Count);

        for (int w = 0; w < 2; w++)
        {
            var week = (await svc.GetWeekStartTimesAsync(sunday.AddDays(7 * w), duration)).Value;
            for (int i = 0; i < 7; i++)
            {
                var summary = range.Value[7 * w + i];
                Assert.Equal(week.Days[i].Date, summary.Date);
                Assert.Equal(week.Days[i].Status, summary.Status);
                Assert.Equal(week.Days[i].Times.Count, summary.FreeCount);
            }
        }

        Assert.Equal(DayBookingStatus.NoShifts, range.Value[2].Status);
        Assert.Equal(DayBookingStatus.Weekend, range.Value[5].Status);
        Assert.Contains(range.Value, d => d.FreeCount > 0);
    }

    [Fact]
    public async Task RangeAvailability_DayFullyBooked_IsFullWithZero()
    {
        var sunday = FutureSunday();
        var monday = sunday.AddDays(1);
        var svc = ServiceWith([Shift(monday, 9, 10)], [App(monday.AddHours(9), 60)], Settings);

        var result = await svc.GetRangeAvailabilityAsync(monday, monday, 30);

        Assert.True(result.IsSuccess);
        var day = Assert.Single(result.Value);
        Assert.Equal(DayBookingStatus.Full, day.Status);
        Assert.Equal(0, day.FreeCount);
    }

    [Theory]
    [InlineData(-1)]                                   // סיום לפני התחלה
    [InlineData(AvailabilityService.MaxRangeDays)]     // 43 ימים
    public async Task RangeAvailability_InvalidRange_Fails(int extraDays)
    {
        var svc = ServiceWith([], [], Settings);
        var from = FutureSunday();
        var result = await svc.GetRangeAvailabilityAsync(from, from.AddDays(extraDays), 30);

        Assert.False(result.IsSuccess);
        Assert.Equal("Range.Invalid", result.Error.Code);
    }

    [Fact]
    public async Task RangeAvailability_FullMonthGrid_IsAllowed()
    {
        var svc = ServiceWith([], [], Settings);
        var from = FutureSunday();
        var result = await svc.GetRangeAvailabilityAsync(from, from.AddDays(AvailabilityService.MaxRangeDays - 1), 30);

        Assert.True(result.IsSuccess);
        Assert.Equal(AvailabilityService.MaxRangeDays, result.Value.Count);
    }

    [Fact]
    public async Task RangeAvailability_InvalidDuration_Fails()
    {
        var svc = ServiceWith([], [], Settings);
        var from = FutureSunday();
        var result = await svc.GetRangeAvailabilityAsync(from, from.AddDays(6), 7);

        Assert.False(result.IsSuccess);
        Assert.Equal("Duration.Invalid", result.Error.Code);
    }

    // ─── GetNextStartTimesAsync: השעות הקרובות למנהלת ────────────────────────

    [Fact]
    public async Task NextStartTimes_FirstTimeOfEachDayWithRoom()
    {
        var sunday = FutureSunday();
        var monday = sunday.AddDays(1);
        var tuesday = sunday.AddDays(2);
        var wednesday = sunday.AddDays(3);
        var svc = ServiceWith(
            [Shift(monday, 9, 12), Shift(tuesday, 9, 10), Shift(wednesday, 20, 23)],
            [App(tuesday.AddHours(9), 60)],   // שלישי מלא
            Settings);

        var result = await svc.GetNextStartTimesAsync(30, 3);

        Assert.True(result.IsSuccess);
        Assert.Equal([monday.AddHours(9), wednesday.AddHours(20)], result.Value.Select(t => t.Start));
    }

    [Fact]
    public async Task NextStartTimes_StopsAtCount()
    {
        var sunday = FutureSunday();
        var svc = ServiceWith(
            [Shift(sunday, 9, 12), Shift(sunday.AddDays(1), 9, 12), Shift(sunday.AddDays(2), 9, 12)], [], Settings);

        var result = await svc.GetNextStartTimesAsync(30, 2);

        Assert.True(result.IsSuccess);
        Assert.Equal(2, result.Value.Count);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(11)]
    public async Task NextStartTimes_InvalidCount_Fails(int count)
    {
        var svc = ServiceWith([], [], Settings);
        var result = await svc.GetNextStartTimesAsync(30, count);

        Assert.False(result.IsSuccess);
        Assert.Equal("Count.Invalid", result.Error.Code);
    }

    // ─── GetDayLoadAsync: מפת עומס למנהלת ─────────────────────────────────────

    [Fact]
    public async Task DayLoad_SumsShiftsAndActiveAppointments()
    {
        var sunday = FutureSunday();
        var monday = sunday.AddDays(1);
        var cancelled = App(monday.AddHours(11), 30);
        cancelled.Status = AppointmentStatus.Cancelled;
        var svc = ServiceWith(
            [Shift(monday, 9, 12), Shift(monday, 20, 23)],
            [App(monday.AddHours(9), 45), App(monday.AddHours(20), 30), cancelled],
            Settings);

        var result = await svc.GetDayLoadAsync(sunday, sunday.AddDays(2));

        Assert.True(result.IsSuccess);
        Assert.Equal(3, result.Value.Count);
        Assert.Equal(new DayLoad(sunday, 0, 0, 0), result.Value[0]);              // בלי משמרת
        Assert.Equal(new DayLoad(monday, 360, 75, 2), result.Value[1]);           // התור שבוטל לא נספר
        Assert.Equal(0, result.Value[2].ShiftMinutes);
    }

    [Theory]
    [InlineData(-1)]
    [InlineData(AvailabilityService.MaxRangeDays)]
    public async Task DayLoad_InvalidRange_Fails(int extraDays)
    {
        var svc = ServiceWith([], [], Settings);
        var from = FutureSunday();
        var result = await svc.GetDayLoadAsync(from, from.AddDays(extraDays));

        Assert.False(result.IsSuccess);
        Assert.Equal("Range.Invalid", result.Error.Code);
    }

    // ─── משמרות פרטיות ───────────────────────────────────────────────────────

    private static WorkShift PrivateShift(DateTime date, int startHour, int endHour)
    {
        var s = Shift(date, startHour, endHour);
        s.IsPrivate = true;
        return s;
    }

    [Fact]
    public async Task WeekStartTimes_OnlyPrivateShift_HiddenFromClient_OpenForAdmin()
    {
        var monday = FutureSunday().AddDays(1);
        var svc = ServiceWith([PrivateShift(monday, 9, 12)], [], Settings);

        var client = await svc.GetWeekStartTimesAsync(monday, 30);
        var admin = await svc.GetWeekStartTimesAsync(monday, 30, ignoreBookingCutoff: true, includePrivateShifts: true);

        Assert.Equal(DayBookingStatus.NoShifts, client.Value.Days[1].Status);
        Assert.Equal(DayBookingStatus.Open, admin.Value.Days[1].Status);
        Assert.NotEmpty(admin.Value.Days[1].Times);
    }

    [Fact]
    public async Task RangeAvailability_PrivateShift_NotCountedForClient()
    {
        var monday = FutureSunday().AddDays(1);
        var svc = ServiceWith([Shift(monday, 9, 10), PrivateShift(monday, 16, 18)], [], Settings);

        var client = await svc.GetRangeAvailabilityAsync(monday, monday, 30);
        var admin = await svc.GetRangeAvailabilityAsync(monday, monday, 30, includePrivateShifts: true);

        Assert.True(client.Value[0].FreeCount < admin.Value[0].FreeCount);
    }

    [Fact]
    public async Task IsSlotAvailable_InPrivateShift_ClientRejected_AdminAllowed()
    {
        var monday = FutureSunday().AddDays(1);
        var svc = ServiceWith([PrivateShift(monday, 9, 12)], [], Settings);
        var start = monday.AddHours(10);

        Assert.False((await svc.IsSlotAvailableAsync(start, 30, includePrivateShifts: false)).IsSuccess);
        Assert.True((await svc.IsSlotAvailableAsync(start, 30, includePrivateShifts: true)).IsSuccess);
    }

    /// <summary>
    /// משמרת רגילה 09:00–12:00 וצמודה אליה משמרת פרטית 12:00–14:00:
    /// לקוחה לא יכולה לקבוע תור שגולש לתוך המשמרת הפרטית.
    /// </summary>
    [Fact]
    public async Task IsSlotAvailable_SpillsIntoAdjacentPrivateShift_ClientRejected()
    {
        var monday = FutureSunday().AddDays(1);
        var svc = ServiceWith([Shift(monday, 9, 12), PrivateShift(monday, 12, 14)], [], Settings);
        var start = monday.AddHours(11).AddMinutes(30); // 30 דק' + באפר 10 → עד 12:10

        Assert.False((await svc.IsSlotAvailableAsync(start, 30, includePrivateShifts: false)).IsSuccess);
        Assert.True((await svc.IsSlotAvailableAsync(start, 30, includePrivateShifts: true)).IsSuccess);
    }

    /// <summary>
    /// ביומן המנהלת: משמרת רגילה 09:00–12:00 וצמודה אליה פרטית 12:00–14:00
    /// מוצגות כשני בלוקים פנויים נפרדים, והשני מסומן כפרטי.
    /// </summary>
    [Fact]
    public void AdminDays_AdjacentPrivateShift_SeparateBlockMarkedPrivate()
    {
        var day = PureSvc.BuildAdminDays(Monday, 1, [Shift(Monday, 9, 12), PrivateShift(Monday, 12, 14)], [], Settings, LongBefore)[0];

        Assert.Equal(2, day.FreeBlocks.Count);
        Assert.False(day.FreeBlocks[0].IsPrivate);
        Assert.Equal(12, day.FreeBlocks[0].End.Hour);
        Assert.True(day.FreeBlocks[1].IsPrivate);
        Assert.Equal(12, day.FreeBlocks[1].Start.Hour);
        Assert.True(day.Shifts[1].IsPrivate);
    }
}
