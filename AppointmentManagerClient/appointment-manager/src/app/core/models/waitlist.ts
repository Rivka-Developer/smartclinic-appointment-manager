// src/app/core/models/waitlist.ts
// רשימת ההמתנה: לקוחה נרשמת ליום ולחלק יום (בוקר או ערב) עם משך.
// כשמתפנה מקום שמתאים לה, נשלח לה מייל, והראשונה שקובעת מקבלת את התור.

import { DayPart } from './appointment';

/** כמה ימים שונים לקוחה יכולה להמתין להם בבת אחת (כמו WaitlistErrors.MaxActiveDays בשרת) */
export const WAITLIST_MAX_DAYS = 5;

/** כמה מיילים לכל היותר נשלחים לרישום אחד (כמו WaitlistEntry.MaxEmails בשרת) */
export const WAITLIST_MAX_EMAILS = 3;

export interface JoinWaitlistRequest {
  /** yyyy-MM-dd */
  date: string;
  part: DayPart;
  durationMinutes: number;
}

/** רישום של הלקוחה */
export interface WaitlistEntryResponse {
  id: string;
  /** היום, כחצות מקומית בלי אזור זמן ("2026-12-31T00:00:00"; WaitlistService מנרמל) */
  date: string;
  part: DayPart;
  durationMinutes: number;
  createdAt: string;
  emailsSent: number;
}

/** רישום כפי שהמנהלת רואה אותו ביומן */
export interface AdminWaitlistEntryResponse extends WaitlistEntryResponse {
  clientId: string;
  clientName: string;
  clientPhone: string;
  lastNotifiedAt: string | null;
}
