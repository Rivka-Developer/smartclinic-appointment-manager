// src/app/core/i18n/i18n.service.ts
// ─────────────────────────────────────────────────────────────────────────────
// שירות השפה של האפליקציה.
//
//   - lang()    – השפה הנוכחית ('he' | 'en'), נשמרת ב-localStorage
//   - dir()     – כיוון הדף ('rtl' | 'ltr')
//   - locale()  – הלוקאל לפורמט תאריכים ומספרים ('he-IL' | 'en-US')
//   - t()       – המילון של השפה הנוכחית. בתבנית: {{ t().lang.switchLabel }}
//
// החלפת שפה טוענת את הדף מחדש. כך LOCALE_ID (שנקבע פעם אחת בעליית האפליקציה),
// פייפ התאריך וכל הערכים שחושבו בבנאי של קומפוננטות מתעדכנים בלי טיפול מיוחד.
// ─────────────────────────────────────────────────────────────────────────────

import { Injectable, computed, signal } from '@angular/core';
import { Dictionary, he } from './he';
import { en } from './en';

export type Lang = 'he' | 'en';

export const LANG_STORAGE_KEY = 'lang';
const DICTIONARIES: Record<Lang, Dictionary> = { he, en };

/** השפה השמורה, או עברית כברירת מחדל. משמש גם את LOCALE_ID ב-app.config.ts */
export function storedLang(): Lang {
  try {
    return localStorage.getItem(LANG_STORAGE_KEY) === 'en' ? 'en' : 'he';
  } catch {
    return 'he';
  }
}

@Injectable({ providedIn: 'root' })
export class I18nService {
  private readonly _lang = signal<Lang>(storedLang());

  readonly lang   = this._lang.asReadonly();
  readonly isRtl  = computed(() => this._lang() === 'he');
  readonly dir    = computed<'rtl' | 'ltr'>(() => this.isRtl() ? 'rtl' : 'ltr');
  readonly locale = computed(() => this._lang() === 'he' ? 'he-IL' : 'en-US');
  readonly t      = computed(() => DICTIONARIES[this._lang()]);

  /** מעדכן את lang ו-dir על <html>. נקרא פעם אחת בעליית האפליקציה */
  applyToDocument(): void {
    const html = document.documentElement;
    html.lang = this._lang();
    html.dir  = this.dir();
  }

  /** מחליף שפה, שומר אותה וטוען את הדף מחדש */
  setLang(lang: Lang): void {
    if (lang === this._lang()) return;
    try { localStorage.setItem(LANG_STORAGE_KEY, lang); } catch { /* מצב פרטי – ממשיכים בלי לשמור */ }
    location.reload();
  }

  /**
   * ממלא ערכים בטקסט: format('עד {{max}} דקות', { max: 40 }) → 'עד 40 דקות'.
   * ערך חסר נשאר כמו שהוא, כדי שיהיה קל לזהות אותו.
   */
  format(text: string, params: Record<string, string | number>): string {
    return text.replace(/\{\{(\w+)\}\}/g, (match, key) =>
      key in params ? String(params[key]) : match);
  }

  /**
   * טקסט להצגה משגיאת HTTP של השרת.
   * בעברית: ההסבר שהשרת שלח (הוא כתוב בעברית ולעיתים מדויק יותר מהמילון).
   * באנגלית: לפי קוד השגיאה במילון errors, עם ערכים מ-params אם השרת שלח.
   * אין הסבר / קוד לא מוכר: fallback.
   */
  errorText(err: unknown, fallback: string): string {
    const body = (err as { error?: unknown } | null)?.error;
    if (!body || typeof body !== 'object') return fallback;
    const e = body as { title?: unknown; code?: unknown; detail?: unknown; description?: unknown; params?: unknown };
    const detail = typeof e.detail === 'string' ? e.detail : typeof e.description === 'string' ? e.description : null;
    if (this.isRtl()) return detail || fallback;
    const errors = this.t().errors as Record<string, string>;
    for (const candidate of [e.title, e.code]) {
      if (typeof candidate === 'string' && errors[candidate]) {
        const params = (e.params && typeof e.params === 'object') ? e.params as Record<string, string | number> : {};
        return this.format(errors[candidate], params);
      }
    }
    return fallback;
  }

  /** קוד השגיאה שהשרת החזיר, אם יש (ProblemDetails.title או Error.code) */
  errorCode(err: unknown): string | null {
    const body = (err as { error?: { title?: unknown; code?: unknown } } | null)?.error;
    const code = body?.title ?? body?.code;
    return typeof code === 'string' ? code : null;
  }

  /**
   * בוחר צורת יחיד/רבים לפי כללי השפה (Intl.PluralRules).
   * forms.one – יחיד, forms.other – רבים, forms.two – זוגי (רק בעברית, למשל "יומיים").
   */
  plural(count: number, forms: { one: string; other: string; two?: string }): string {
    const rule = new Intl.PluralRules(this.locale()).select(count);
    const text = rule === 'one' ? forms.one : rule === 'two' && forms.two ? forms.two : forms.other;
    return this.format(text, { count });
  }
}
