// =====================================
// קובץ: UniqueConstraintViolationException.cs
// שכבה: Domain → Common
// תפקיד: חריגה שמסמנת שבסיס הנתונים דחה שמירה בגלל ערך כפול באינדקס ייחודי
//         (למשל שני משתמשים עם אותו אימייל, או שתי לקוחות עם אותו טלפון).
//         קורה כששתי בקשות עוברות במקביל את בדיקת הכפילות בקוד ושתיהן מנסות לשמור.
//         UnitOfWork ממיר את שגיאת ה-DB לחריגה זו, והסרביס מחזיר שגיאת Conflict מסודרת.
// =====================================

namespace AppointmentManager.Domain.Common;

/// <summary>
/// חריגה: ניסיון לשמור ערך שכבר קיים באינדקס ייחודי.
/// </summary>
public class UniqueConstraintViolationException : Exception
{
    /// <summary>
    /// קונסטרקטור עם הודעה והחריגה המקורית.
    /// </summary>
    public UniqueConstraintViolationException(string message, Exception innerException)
        : base(message, innerException)
    {
    }
}
