using AppointmentManager.Application;
using AppointmentManager.Application.DTOs;
using AppointmentManager.Domain.Entities;
using AutoMapper;
using Microsoft.Extensions.Logging.Abstractions;

namespace AppointmentManager.Tests.Services;

/// <summary>שעת סגירת הרישום מוחזרת ב-API, אבל עדכון הגדרות לא משנה אותה.</summary>
public class SettingsMappingTests
{
    private static readonly IMapper Mapper = new MapperConfiguration(
        cfg => cfg.AddProfile<MappingProfile>(), NullLoggerFactory.Instance).CreateMapper();

    [Fact]
    public void ToDto_IncludesLateBookingCutoffHour()
    {
        var dto = Mapper.Map<SystemSettingsDto>(new SystemSettings { LateBookingCutoffHour = 21 });

        Assert.Equal(21, dto.LateBookingCutoffHour);
    }

    [Fact]
    public void UpdateFromDto_KeepsLateBookingCutoffHour()
    {
        var existing = new SystemSettings { LateBookingCutoffHour = 21, BufferTime = 5 };

        Mapper.Map(new SystemSettingsDto { BufferTime = 10 }, existing);

        Assert.Equal(21, existing.LateBookingCutoffHour);
        Assert.Equal(10, existing.BufferTime);
    }
}
