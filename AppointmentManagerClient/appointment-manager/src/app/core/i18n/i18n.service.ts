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
   * בוחר צורת יחיד/רבים לפי כללי השפה (Intl.PluralRules).
   * forms.one – יחיד, forms.other – רבים, forms.two – זוגי (רק בעברית, למשל "יומיים").
   */
  plural(count: number, forms: { one: string; other: string; two?: string }): string {
    const rule = new Intl.PluralRules(this.locale()).select(count);
    const text = rule === 'one' ? forms.one : rule === 'two' && forms.two ? forms.two : forms.other;
    return this.format(text, { count });
  }
}
