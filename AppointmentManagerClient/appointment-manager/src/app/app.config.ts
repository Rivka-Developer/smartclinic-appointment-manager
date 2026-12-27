// src/app/app.config.ts
// ─────────────────────────────────────────────────────────────────────────────
// הגדרות האפליקציה הגלובליות (Application Config).
//
// קובץ זה מרכז את כל ה"ספקים" (providers) של האפליקציה:
//   - ניתוב (Router)
//   - תקשורת HTTP עם interceptors
//   - אנימציות
//   - הגדרות לוקאל (שפה/מטבע/תאריכים)
//
// מועבר ל-bootstrapApplication() ב-main.ts.
// ─────────────────────────────────────────────────────────────────────────────

import { ApplicationConfig, provideZoneChangeDetection, LOCALE_ID, inject, provideAppInitializer } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideAnimations } from '@angular/platform-browser/animations';
import { routes } from './app.routes';
import { jwtInterceptor } from './core/interceptors/jwt.interceptor';
import { registerLocaleData } from '@angular/common';
import localeHe from '@angular/common/locales/he'; // נתוני לוקאל עברית
import localeEn from '@angular/common/locales/en'; // נתוני לוקאל אנגלית
import { I18nService, storedLang } from './core/i18n/i18n.service';

// רישום נתוני הלוקאלים – נדרש לפני שניתן להשתמש ב-LOCALE_ID
// מאפשר לפייפים כגון DatePipe ו-CurrencyPipe לעבוד בשפה שנבחרה
registerLocaleData(localeHe);
registerLocaleData(localeEn);

export const appConfig: ApplicationConfig = {
  providers: [
    // אופטימיזציה: מאחד (coalesces) אירועי שינוי zone כדי להפחית renders מיותרים
    provideZoneChangeDetection({ eventCoalescing: true }),

    // מספק את מערכת הניתוב עם הנתיבים שהוגדרו ב-app.routes.ts
    provideRouter(routes),

    // מספק את HttpClient עם ה-JWT interceptor –
    // כל בקשת HTTP שתצא תעבור דרך jwtInterceptor (שמוסיף את הטוקן)
    provideHttpClient(withInterceptors([jwtInterceptor])),

    // מספק תמיכה באנימציות Angular (דרוש לדיאלוגים ומעברים)
    provideAnimations(),

    // שפת הלוקאל לפי השפה שנבחרה – משפיע על DatePipe, NumberPipe וכו'.
    // נקבע פעם אחת בעליית האפליקציה; החלפת שפה טוענת את הדף מחדש.
    { provide: LOCALE_ID, useFactory: () => storedLang() },

    // מעדכן lang ו-dir על <html> לפי השפה שנבחרה
    provideAppInitializer(() => inject(I18nService).applyToDocument())
  ]
};
