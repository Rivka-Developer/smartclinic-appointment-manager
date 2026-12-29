// =====================================
// קובץ: EmailTemplates.cs
// שכבה: Application → Helpers
// תפקיד: תבניות HTML מעוצבות לאימיילים, בעברית (RTL) או באנגלית (LTR).
//         כל תבנית מחזירה EmailMessage = נושא + גוף, בשפה המועדפת של הנמען.
//         בעברית: תאריך עברי ראשי ולועזי משני. באנגלית: לועזי ראשי ועברי משני
//         בתעתיק (כמו Intl בצד הלקוח, למשל "17 Tevet 5787").
// =====================================

using System.Globalization;
using System.Net;
using System.Text;
using AppointmentManager.Domain.Common;

namespace AppointmentManager.Application.Helpers;

public static class EmailTemplates
{
    /// <summary>אימייל מוכן לשליחה: נושא וגוף HTML.</summary>
    public record EmailMessage(string Subject, string Body);

    /// <summary>שורה בדוח היומי. ClientName = null כשאין לקוח משויך ("לקוח לא ידוע").</summary>
    public record AppointmentReportRow(DateTime StartTime, DateTime EndTime, string? ClientName);

    /// <summary>ממתינה אחת ברשימת ההמתנה למחר, לשורת הממתינות בדוח היומי.</summary>
    public record WaitlistReportRow(string ClientName, bool IsEvening, int DurationMinutes);

    private static readonly CultureInfo EnUs = CultureInfo.GetCultureInfo("en-US");

    // ── טקסטים לפי שפה ──────────────────────────────────────────────────────

    /// <summary>כל הטקסטים הקבועים של המיילים בשפה אחת.</summary>
    private sealed record Texts(
        bool Rtl,
        string Lang,
        string Tagline,
        string Footer,
        string Greeting,          // {0} = שם
        string DateLabel,
        string TimeLabel,
        string DurationLabel,
        string Minutes,           // {0} = מספר דקות
        // אישור
        string ConfirmSubject,
        string ConfirmTitle,
        string ConfirmLead,
        string ConfirmFooter,     // {0} = שעות עד סגירת אפשרות הביטול
        // ביטול
        string CancelSubject,
        string CancelTitle,
        string CancelLead,
        string CancelFooter,
        // תזכורת
        string ReminderSubject,
        string ReminderTitle,
        string ReminderLead,
        string ReminderFooter,
        // העברת תור
        string SwapSubject,
        string SwapTitle,
        string SwapLead,
        string SwapFooter,
        // דוח יומי
        string ReportSubject,     // {0} = תאריך קצר
        string ReportTitle,       // {0} = תאריך
        string ReportGreeting,
        string ReportLead,        // {0} = מספר תורים, {1} = תאריך
        string ReportTimeCol,
        string ReportClientCol,
        string ReportDurationCol,
        string ReportShortMinutes,// {0} = דקות
        string ReportTotal,
        string ReportHours,       // {0} = שעות:דקות
        string ReportEmpty,
        string UnknownClient);

    private static readonly Texts He = new(
        Rtl: true,
        Lang: Languages.Hebrew,
        Tagline: "מערכת ניהול תורים חכמה",
        Footer: "הודעה זו נשלחה אוטומטית — אנא אל תשיב אליה",
        Greeting: "שלום <strong>{0}</strong>,",
        DateLabel: "תאריך",
        TimeLabel: "שעה",
        DurationLabel: "משך הטיפול",
        Minutes: "{0} דקות",
        ConfirmSubject: "אישור קביעת תור - SmartClinic",
        ConfirmTitle: "אישור קביעת תור",
        ConfirmLead: "תורך <strong>נקבע בהצלחה</strong> — אנו מצפים לראותך!",
        ConfirmFooter: "שימי לב: ביטול פחות מ-{0} שעות לפני התור, או אי-הגעה, כרוכים בתשלום של 50% מעלות הטיפול.",
        CancelSubject: "ביטול תור - SmartClinic",
        CancelTitle: "ביטול תור",
        CancelLead: "תורך <strong>בוטל</strong> — נשמח לראותך בפעם אחרת.",
        CancelFooter: "לקביעת תור חדש, אנא היכנס/י למערכת.",
        ReminderSubject: "תזכורת לתור ב-SmartClinic",
        ReminderTitle: "תזכורת לתור שלך",
        ReminderLead: "תזכורת: יש לך <strong>תור קרוב</strong> — אנו מצפים לראותך!",
        ReminderFooter: "לא תוכלי להגיע? אפשר להציע את התור ללקוחה אחרת ב\"תורים פנויים\" במערכת.",
        SwapSubject: "העברת תור בהצלחה - SmartClinic",
        SwapTitle: "העברת תור",
        SwapLead: "תורך <strong>הועבר בהצלחה</strong> ללקוחה אחרת — אינך צריכה להגיע.",
        SwapFooter: "לקביעת תור חדש, אנא היכנסי למערכת.",
        ReportSubject: "דו\"ח תורים מפורט למחר ({0})",
        ReportTitle: "דו\"ח תורים למחר — {0}",
        ReportGreeting: "שלום,",
        ReportLead: "להלן <strong>סיכום {0} התורים</strong> המתוכננים למחר, {1}:",
        ReportTimeCol: "שעה",
        ReportClientCol: "לקוח/ה",
        ReportDurationCol: "משך",
        ReportShortMinutes: "{0} דק'",
        ReportTotal: "סה\"כ זמן טיפולים",
        ReportHours: "{0} ש'",
        ReportEmpty: "אין תורים מתוכננים למחר",
        UnknownClient: "לקוח לא ידוע");

    private static readonly Texts En = new(
        Rtl: false,
        Lang: Languages.English,
        Tagline: "Smart appointment management",
        Footer: "This message was sent automatically — please do not reply",
        Greeting: "Hello <strong>{0}</strong>,",
        DateLabel: "Date",
        TimeLabel: "Time",
        DurationLabel: "Duration",
        Minutes: "{0} minutes",
        ConfirmSubject: "Appointment confirmed - SmartClinic",
        ConfirmTitle: "Appointment confirmed",
        ConfirmLead: "Your appointment was <strong>booked successfully</strong> — we look forward to seeing you!",
        ConfirmFooter: "Please note: cancelling less than {0} hours before the appointment, or not showing up, incurs a charge of 50% of the treatment price.",
        CancelSubject: "Appointment cancelled - SmartClinic",
        CancelTitle: "Appointment cancelled",
        CancelLead: "Your appointment was <strong>cancelled</strong> — we hope to see you another time.",
        CancelFooter: "To book a new appointment, please log in to the system.",
        ReminderSubject: "Appointment reminder - SmartClinic",
        ReminderTitle: "Reminder: your upcoming appointment",
        ReminderLead: "Reminder: you have an <strong>upcoming appointment</strong> — we look forward to seeing you!",
        ReminderFooter: "Can't make it? You can offer your appointment to another client under \"Open slots\" in the system.",
        SwapSubject: "Appointment transferred - SmartClinic",
        SwapTitle: "Appointment transferred",
        SwapLead: "Your appointment was <strong>transferred</strong> to another client — you do not need to come.",
        SwapFooter: "To book a new appointment, please log in to the system.",
        ReportSubject: "Detailed report of tomorrow's appointments ({0})",
        ReportTitle: "Tomorrow's appointments — {0}",
        ReportGreeting: "Hello,",
        ReportLead: "Here is a <strong>summary of the {0} appointments</strong> scheduled for tomorrow, {1}:",
        ReportTimeCol: "Time",
        ReportClientCol: "Client",
        ReportDurationCol: "Duration",
        ReportShortMinutes: "{0} min",
        ReportTotal: "Total treatment time",
        ReportHours: "{0} h",
        ReportEmpty: "No appointments scheduled for tomorrow",
        UnknownClient: "Unknown client");

    /// <summary>הטקסטים לפי קוד השפה. שפה לא מוכרת = עברית.</summary>
    private static Texts For(string? lang) => lang == Languages.English ? En : He;

    /// <summary>קידוד HTML לערכים שהגיעו מהמשתמש (שמות), כדי שלא יוזרק HTML למייל.</summary>
    private static string Enc(string? value) => WebUtility.HtmlEncode(value ?? string.Empty);

    // ── המרת תאריך לעברי — מבוסס על HebrewCalendarService.ts ────────────────

    private static readonly HebrewCalendar _hc = new();

    // זהה לגישה ב-toHebrewLetters() ב-hebrew-calendar.service.ts
    private static readonly string[] _ones = ["", "א", "ב", "ג", "ד", "ה", "ו", "ז", "ח", "ט"];
    private static readonly string[] _tens = ["", "י", "כ", "ל"];

    private static string ToHebrewDay(int n)
    {
        if (n == 15) return "ט\"ו";
        if (n == 16) return "ט\"ז";
        if (n % 10 == 0) return _tens[n / 10] + "׳";
        if (n < 10)      return _ones[n] + "׳";
        return _tens[n / 10] + "\"" + _ones[n % 10];
    }

    /// <summary>
    /// שם החודש העברי לפי מספרו ב-HebrewCalendar של .NET.
    /// בשנה מעוברת: 6 = אדר א׳, 7 = אדר ב׳, ומשם כל החודשים זזים באחד.
    /// </summary>
    private static (string He, string En) HebrewMonthName(int month, bool leap) => (month, leap) switch
    {
        (1,  _)     => ("תשרי", "Tishri"),
        (2,  _)     => ("חשוון", "Heshvan"),
        (3,  _)     => ("כסלו", "Kislev"),
        (4,  _)     => ("טבת", "Tevet"),
        (5,  _)     => ("שבט", "Shevat"),
        (6,  false) => ("אדר", "Adar"),
        (6,  true)  => ("אדר א׳", "Adar I"),
        (7,  false) => ("ניסן", "Nisan"),
        (7,  true)  => ("אדר ב׳", "Adar II"),
        (8,  false) => ("אייר", "Iyar"),
        (8,  true)  => ("ניסן", "Nisan"),
        (9,  false) => ("סיוון", "Sivan"),
        (9,  true)  => ("אייר", "Iyar"),
        (10, false) => ("תמוז", "Tamuz"),
        (10, true)  => ("סיוון", "Sivan"),
        (11, false) => ("אב", "Av"),
        (11, true)  => ("תמוז", "Tamuz"),
        (12, false) => ("אלול", "Elul"),
        (12, true)  => ("אב", "Av"),
        (13, true)  => ("אלול", "Elul"),
        _           => (month.ToString(), month.ToString())
    };

    /// <summary>תאריך עברי באותיות, למשל "י״ז בטבת".</summary>
    private static string HebrewDate(DateTime date)
    {
        int year  = _hc.GetYear(date);
        int month = _hc.GetMonth(date);
        int day   = _hc.GetDayOfMonth(date);
        return $"{ToHebrewDay(day)} ב{HebrewMonthName(month, _hc.IsLeapYear(year)).He}";
    }

    /// <summary>תאריך עברי בתעתיק אנגלי, כמו Intl ('en-u-ca-hebrew'): "17 Tevet 5787".</summary>
    private static string HebrewDateEn(DateTime date)
    {
        int year  = _hc.GetYear(date);
        int month = _hc.GetMonth(date);
        int day   = _hc.GetDayOfMonth(date);
        return $"{day} {HebrewMonthName(month, _hc.IsLeapYear(year)).En} {year}";
    }

    /// <summary>תאריך לועזי מלא באנגלית: "Sunday, December 27, 2026".</summary>
    private static string GregorianLongEn(DateTime date) => date.ToString("dddd, MMMM d, yyyy", EnUs);

    /// <summary>תאריך ראשי (מודגש) + משני קטן בצד, לפי השפה.</summary>
    private static string FormatDate(DateTime date, Texts t)
    {
        var (main, sub) = t.Rtl
            ? (HebrewDate(date), date.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture))
            : (GregorianLongEn(date), HebrewDateEn(date));
        return $"{main} <span style=\"font-size:12px;color:#9ca3af;font-weight:400;\">({sub})</span>";
    }

    private static string Time(DateTime date) => date.ToString("HH:mm", CultureInfo.InvariantCulture);

    // ── תבנית עטיפה אחידה (header כחול כמו דף הבית) ───────────────────────────

    private static string Wrap(string title, string bodyContent, string businessName, Texts t)
    {
        string dir = t.Rtl ? "rtl" : "ltr";
        return $"""
        <!DOCTYPE html>
        <html dir="{dir}" lang="{t.Lang}">
        <head>
          <meta charset="UTF-8">
          <meta name="viewport" content="width=device-width,initial-scale=1.0">
          <link href="https://fonts.googleapis.com/css2?family=Heebo:wght@400;500;600;700&display=swap" rel="stylesheet">
        </head>
        <body style="margin:0;padding:0;background-color:#f8fafc;font-family:'Heebo','Segoe UI',Tahoma,Arial,sans-serif;direction:{dir};">
          <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f8fafc;">
            <tr><td align="center" style="padding:32px 16px;">
              <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);border:1px solid #e2e8f0;">

                <!-- Header – תמיד כחול ראשי -->
                <tr>
                  <td style="background:linear-gradient(135deg,#1e3a5f 0%,#2d5282 100%);padding:36px 40px;text-align:center;">
                    <h1 style="color:#ffffff;margin:0 0 4px;font-size:24px;font-weight:700;letter-spacing:0.3px;">SmartClinic</h1>
                    <p style="color:rgba(255,255,255,0.70);margin:0 0 20px;font-size:13px;">{t.Tagline}</p>
                    <p style="color:#ffffff;font-size:18px;font-weight:600;margin:0;">{title}</p>
                  </td>
                </tr>

                <!-- Body -->
                <tr>
                  <td style="padding:36px 40px;">
                    {bodyContent}
                  </td>
                </tr>

                <!-- Footer -->
                <tr>
                  <td style="background:#f8fafc;padding:20px 40px;text-align:center;border-top:1px solid #e2e8f0;">
                    <p style="color:#6b7280;font-size:13px;margin:0 0 3px;">{Enc(businessName)}</p>
                    <p style="color:#9ca3af;font-size:12px;margin:0;">{t.Footer}</p>
                  </td>
                </tr>

              </table>
            </td></tr>
          </table>
        </body>
        </html>
        """;
    }

    // ── שורת מידע בטבלת פרטים ──────────────────────────────────────────────

    private static string InfoRow(string label, string value) => $"""
        <tr>
          <td style="padding:11px 0;border-bottom:1px solid #e2e8f0;">
            <span style="color:#6b7280;font-size:12px;">{label}</span>
            <span style="display:block;color:#111827;font-size:16px;font-weight:600;margin-top:2px;">{value}</span>
          </td>
        </tr>
        """;

    // ── כרטיס פרטי תור אחיד (פס צבע בצד שבו מתחיל הטקסט) ────────────────────

    private static string InfoCard(string accentColor, string tableRows, Texts t)
    {
        string side = t.Rtl ? "right" : "left";
        return $"""
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-{side}:3px solid {accentColor};border-radius:10px;padding:20px 24px;margin-bottom:24px;">
          <table width="100%" cellpadding="0" cellspacing="0">
            {tableRows}
          </table>
        </div>
        """;
    }

    /// <summary>גוף אחיד למיילים ללקוחה: ברכה, משפט פתיחה, כרטיס פרטים ושורת סיום.</summary>
    /// afterCard = HTML אופציונלי מתחת לכרטיס (למשל כפתור).
    private static string ClientBody(Texts t, string fullName, string lead, string accent, string rows, string footer, string afterCard = "") => $"""
        <p style="color:#111827;font-size:17px;margin:0 0 8px;">{string.Format(t.Greeting, Enc(fullName))}</p>
        <p style="color:#374151;font-size:15px;margin:0 0 24px;">{lead}</p>

        {InfoCard(accent, rows, t)}

        {afterCard}

        <p style="color:#6b7280;font-size:14px;margin:0;">{footer}</p>
        """;

    /// <summary>שורות תאריך + שעה בכרטיס.</summary>
    private static string DateTimeRows(DateTime startTime, Texts t) =>
        InfoRow(t.DateLabel, FormatDate(startTime, t)) +
        InfoRow(t.TimeLabel, Time(startTime));

    // ── אישור קביעת תור ────────────────────────────────────────────────────

    /// <summary>
    /// מייל אישור קביעת תור. השורה התחתונה מציגה את מדיניות הביטול והאי-הגעה,
    /// לפי מספר השעות שמוגדר ב-SystemSettings (CancellationDeadlineHours).
    /// </summary>
    public static EmailMessage BookingConfirmation(string fullName, DateTime startTime, int durationMinutes, int cancellationDeadlineHours, string businessName, string? lang)
    {
        var t = For(lang);
        string rows = DateTimeRows(startTime, t) +
                      InfoRow(t.DurationLabel, string.Format(t.Minutes, durationMinutes));
        string footer = string.Format(t.ConfirmFooter, cancellationDeadlineHours);
        string content = ClientBody(t, fullName, t.ConfirmLead, "#10b981", rows, footer,
                                    AddToCalendarButton(startTime, durationMinutes, businessName, t));
        return new(t.ConfirmSubject, Wrap(t.ConfirmTitle, content, businessName, t));
    }

    /// <summary>כותרת התור ביומן של הלקוחה – כמו בכפתור שבאתר (calendar-export.ts).</summary>
    public static string CalendarEventTitle(string? businessName, string? lang)
    {
        string name = string.IsNullOrWhiteSpace(businessName) ? "SmartClinic" : businessName.Trim();
        return lang == Languages.English ? $"Appointment - {name}" : $"תור - {name}";
    }

    /// <summary>כפתור "הוספה ליומן Google" – קישור בלבד, בלי קובץ מצורף ובלי פנייה לשרת שלנו.</summary>
    private static string AddToCalendarButton(DateTime startTime, int durationMinutes, string businessName, Texts t)
    {
        string url = CalendarLinks.GoogleCalendarUrl(CalendarEventTitle(businessName, t.Lang), startTime, durationMinutes);
        string label = t.Rtl ? "הוספה ליומן Google" : "Add to Google Calendar";
        return $"""
            <p style="margin:0 0 24px;text-align:center;">
              <a href="{Enc(url)}" style="display:inline-block;background:#ffffff;color:#1e3a5f;border:1px solid #1e3a5f;text-decoration:none;padding:10px 24px;border-radius:10px;font-weight:600;font-size:14px;">{label}</a>
            </p>
            """;
    }

    // ── ביטול תור ──────────────────────────────────────────────────────────

    public static EmailMessage BookingCancellation(string fullName, DateTime startTime, string businessName, string? lang)
    {
        var t = For(lang);
        string content = ClientBody(t, fullName, t.CancelLead, "#ef4444", DateTimeRows(startTime, t), t.CancelFooter);
        return new(t.CancelSubject, Wrap(t.CancelTitle, content, businessName, t));
    }

    // ── תזכורת לתור ────────────────────────────────────────────────────────

    public static EmailMessage AppointmentReminder(string fullName, DateTime startTime, string businessName, string? lang)
    {
        var t = For(lang);
        string content = ClientBody(t, fullName, t.ReminderLead, "#2d5282", DateTimeRows(startTime, t), t.ReminderFooter);
        return new(t.ReminderSubject, Wrap(t.ReminderTitle, content, businessName, t));
    }

    // ── העברת תור (מציעה) ──────────────────────────────────────────────────────

    public static EmailMessage SwapTransferredAway(string fullName, DateTime startTime, string businessName, string? lang)
    {
        var t = For(lang);
        string content = ClientBody(t, fullName, t.SwapLead, "#f59e0b", DateTimeRows(startTime, t), t.SwapFooter);
        return new(t.SwapSubject, Wrap(t.SwapTitle, content, businessName, t));
    }

    // ── הודעה כללית דחופה לכל הלקוחות ─────────────────────────────────────

    /// <summary>
    /// מייל של הודעה כללית. הכותרת והתוכן נכתבו ע"י המנהלת ונשלחים כמו שהם
    /// (בשפה שבה נכתבו); המעטפת – ברכה, תוויות וכפתור – בשפת הנמענת.
    /// siteUrl = כתובת האתר לכפתור "לאתר", או null כדי לא להציג כפתור.
    /// </summary>
    public static EmailMessage Announcement(string fullName, string title, string body, string businessName, string? siteUrl, string? lang)
    {
        var t = For(lang);
        string side = t.Rtl ? "right" : "left";
        string label = t.Rtl ? "הודעה חשובה" : "Important notice";
        string button = t.Rtl ? "לאתר" : "Go to the site";

        // שבירות שורה בתוכן נשמרות – אחרי הקידוד, כדי שלא יוזרק HTML
        string bodyHtml = Enc(body).Replace("\r\n", "\n").Replace("\n", "<br>");

        string link = string.IsNullOrWhiteSpace(siteUrl)
            ? string.Empty
            : $"""
              <p style="margin:0;text-align:center;">
                <a href="{Enc(siteUrl)}" style="display:inline-block;background:#1e3a5f;color:#ffffff;text-decoration:none;padding:12px 28px;border-radius:10px;font-weight:600;font-size:15px;">{button}</a>
              </p>
              """;

        string content = $"""
            <p style="color:#111827;font-size:17px;margin:0 0 20px;">{string.Format(t.Greeting, Enc(fullName))}</p>

            <div style="background:#fef2f2;border:1px solid #fecaca;border-{side}:4px solid #dc2626;border-radius:10px;padding:20px 24px;margin-bottom:24px;">
              <p style="color:#b91c1c;font-size:12px;font-weight:700;margin:0 0 6px;letter-spacing:0.3px;">{label}</p>
              <p style="color:#111827;font-size:18px;font-weight:700;margin:0 0 10px;">{Enc(title)}</p>
              <p style="color:#374151;font-size:15px;line-height:1.7;margin:0;">{bodyHtml}</p>
            </div>

            {link}
            """;

        string subject = $"{label}: {title} - {businessName}";
        return new(subject, Wrap(Enc(title), content, businessName, t));
    }

    // ── רשימת המתנה: התפנה מקום ────────────────────────────────────────────

    /// <summary>כמה שעות לכל היותר מוצגות במייל (השאר: "ועוד N").</summary>
    public const int WaitlistMaxTimesShown = 8;

    /// <summary>
    /// מייל לממתינה: התפנה מקום ביום ובחלק היום שנרשמה אליהם, באורך שהיא צריכה.
    /// המייל נשלח לכל הממתינות המתאימות, והראשונה שקובעת מקבלת את התור.
    /// times = שעות ההתחלה הפנויות כרגע (לפי הסדר). siteUrl = לכפתור "לקביעת תור", או null.
    /// </summary>
    public static EmailMessage WaitlistSlotsOpened(string fullName, DateTime date, bool isEvening,
        IReadOnlyList<DateTime> times, int durationMinutes, string businessName, string? siteUrl, string? lang)
    {
        var t = For(lang);
        string part = t.Rtl ? (isEvening ? "ערב" : "בוקר") : (isEvening ? "Evening" : "Morning");
        string partLabel = t.Rtl ? "חלק היום" : "Part of day";
        string timesLabel = t.Rtl ? "שעות פנויות" : "Available times";
        string title = t.Rtl ? "התפנה מקום!" : "A spot opened up!";
        string lead = t.Rtl
            ? "התפנה מקום <strong>ביום שחיכית לו</strong> ברשימת ההמתנה:"
            : "A spot opened up <strong>on the day you were waiting for</strong>:";
        string footer = t.Rtl
            ? "המייל נשלח לכל הממתינות ליום הזה, והראשונה שקובעת מקבלת את התור. השעות נכונות לרגע שליחת המייל."
            : "This email went to everyone waiting for this day, and the first to book gets the spot. The times are correct as of when this email was sent.";
        string button = t.Rtl ? "לקביעת תור" : "Book now";

        var shown = times.Take(WaitlistMaxTimesShown).Select(Time);
        string timesText = string.Join(" · ", shown);
        int more = times.Count - WaitlistMaxTimesShown;
        if (more > 0) timesText += t.Rtl ? $" ועוד {more}" : $" and {more} more";

        string rows = InfoRow(t.DateLabel, FormatDate(date, t)) +
                      InfoRow(partLabel, part) +
                      InfoRow(timesLabel, timesText) +
                      InfoRow(t.DurationLabel, string.Format(t.Minutes, durationMinutes));

        string link = string.IsNullOrWhiteSpace(siteUrl)
            ? string.Empty
            : $"""
              <p style="margin:0 0 20px;text-align:center;">
                <a href="{Enc(siteUrl)}" style="display:inline-block;background:#10b981;color:#ffffff;text-decoration:none;padding:12px 28px;border-radius:10px;font-weight:600;font-size:15px;">{button}</a>
              </p>
              """;

        string content = $"""
            <p style="color:#111827;font-size:17px;margin:0 0 8px;">{string.Format(t.Greeting, Enc(fullName))}</p>
            <p style="color:#374151;font-size:15px;margin:0 0 24px;">{lead}</p>

            {InfoCard("#10b981", rows, t)}

            {link}
            <p style="color:#6b7280;font-size:14px;margin:0;">{footer}</p>
            """;

        string shortDate = date.ToString("dd/MM", CultureInfo.InvariantCulture);
        string subject = t.Rtl
            ? $"התפנה מקום ב{HebrewDate(date)} ({shortDate}), {part} - {businessName}"
            : $"A spot opened up on {shortDate} ({part}) - {businessName}";
        return new(subject, Wrap(title, content, businessName, t));
    }

    // ── דו"ח יומי למנהל ────────────────────────────────────────────────────

    /// <summary>שורת הממתינות בדוח: מי ממתינה למחר, באיזה חלק יום ולכמה דקות. ריק = אין שורה.</summary>
    private static string WaitlistReportLine(IReadOnlyList<WaitlistReportRow>? waiting, Texts t)
    {
        if (waiting == null || waiting.Count == 0) return string.Empty;
        string label = t.Rtl ? $"ממתינות ברשימת ההמתנה ({waiting.Count})" : $"On the waitlist ({waiting.Count})";
        var names = waiting.Select(w =>
        {
            string part = t.Rtl ? (w.IsEvening ? "ערב" : "בוקר") : (w.IsEvening ? "evening" : "morning");
            return $"{Enc(w.ClientName)} ({part}, {string.Format(t.ReportShortMinutes, w.DurationMinutes)})";
        });
        return $"""
            <p style="color:#374151;font-size:14px;margin:0;"><strong style="color:#1e3a5f;">{label}:</strong> {string.Join(" · ", names)}</p>
            """;
    }

    public static EmailMessage AdminDailyReport(DateTime tomorrow, List<AppointmentReportRow> rows, string businessName, string? lang,
        IReadOnlyList<WaitlistReportRow>? waiting = null)
    {
        var t = For(lang);
        string start = t.Rtl ? "right" : "left"; // צד תחילת הטקסט
        string end = t.Rtl ? "left" : "right";   // הצד הנגדי (עמודת המשך)

        var tableRows = new StringBuilder();
        double totalMinutes = 0;

        foreach (var row in rows)
        {
            double duration = (row.EndTime - row.StartTime).TotalMinutes;
            totalMinutes += duration;
            tableRows.Append($"""
                <tr>
                  <td style="padding:11px 14px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#111827;white-space:nowrap;">{Time(row.StartTime)}</td>
                  <td style="padding:11px 14px;border-bottom:1px solid #e2e8f0;color:#374151;">{(row.ClientName == null ? t.UnknownClient : Enc(row.ClientName))}</td>
                  <td style="padding:11px 14px;border-bottom:1px solid #e2e8f0;color:#6b7280;text-align:{end};white-space:nowrap;">{string.Format(t.ReportShortMinutes, duration)}</td>
                </tr>
                """);
        }

        string emptyRow = rows.Count == 0
            ? $"""<tr><td colspan="3" style="padding:20px;text-align:center;color:#6b7280;">{t.ReportEmpty}</td></tr>"""
            : string.Empty;

        var hours = Math.Floor(totalMinutes / 60);
        var minutes = totalMinutes % 60;
        string summaryRow = rows.Count > 0
            ? $"""
              <tr style="background:#eef2ff;">
                <td colspan="2" style="padding:11px 14px;font-weight:700;color:#1e3a5f;">{t.ReportTotal}</td>
                <td style="padding:11px 14px;font-weight:700;color:#1e3a5f;text-align:{end};">{string.Format(t.ReportHours, $"{hours}:{minutes:00}")}</td>
              </tr>
              """
            : string.Empty;

        string content = $"""
            <p style="color:#111827;font-size:17px;margin:0 0 8px;">{t.ReportGreeting}</p>
            <p style="color:#374151;font-size:15px;margin:0 0 24px;">{string.Format(t.ReportLead, rows.Count, FormatDate(tomorrow, t))}</p>

            <div style="border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;margin-bottom:16px;">
              <table width="100%" cellpadding="0" cellspacing="0">
                <thead>
                  <tr style="background:#f8fafc;">
                    <th style="padding:12px 14px;text-align:{start};color:#6b7280;font-size:12px;font-weight:600;letter-spacing:0.5px;border-bottom:1px solid #e2e8f0;">{t.ReportTimeCol}</th>
                    <th style="padding:12px 14px;text-align:{start};color:#6b7280;font-size:12px;font-weight:600;border-bottom:1px solid #e2e8f0;">{t.ReportClientCol}</th>
                    <th style="padding:12px 14px;text-align:{end};color:#6b7280;font-size:12px;font-weight:600;border-bottom:1px solid #e2e8f0;">{t.ReportDurationCol}</th>
                  </tr>
                </thead>
                <tbody>
                  {tableRows}{emptyRow}
                </tbody>
                {(rows.Count > 0 ? $"<tfoot>{summaryRow}</tfoot>" : "")}
              </table>
            </div>
            {WaitlistReportLine(waiting, t)}
            """;

        // נושא: בעברית התאריך העברי ולידו הלועזי, באנגלית הלועזי הקצר.
        // כותרת: בעברית התאריך העברי, באנגלית הלועזי המלא.
        string subjectDate = t.Rtl
            ? $"{HebrewDate(tomorrow)}, {tomorrow.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture)}"
            : tomorrow.ToString("MMM d, yyyy", EnUs);
        string titleDate = t.Rtl ? HebrewDate(tomorrow) : GregorianLongEn(tomorrow);

        return new(
            string.Format(t.ReportSubject, subjectDate),
            Wrap(string.Format(t.ReportTitle, titleDate), content, businessName, t));
    }
}
