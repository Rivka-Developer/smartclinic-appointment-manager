// =====================================
// קובץ: Languages.cs
// שכבה: Domain → Common
// תפקיד: השפות שהמערכת תומכת בהן (קוד בן שתי אותיות, כמו בצד הלקוח).
//         השפה נשמרת אצל המשתמש וקובעת את שפת המיילים והצ'אטבוט.
// =====================================

namespace AppointmentManager.Domain.Common;

public static class Languages
{
    public const string Hebrew = "he";
    public const string English = "en";

    /// <summary>האם הקוד הוא שפה נתמכת ("he" או "en").</summary>
    public static bool IsSupported(string? lang) => lang is Hebrew or English;

    /// <summary>מחזיר את השפה אם היא נתמכת, ואחרת עברית.</summary>
    public static string Normalize(string? lang) => IsSupported(lang) ? lang! : Hebrew;
}
