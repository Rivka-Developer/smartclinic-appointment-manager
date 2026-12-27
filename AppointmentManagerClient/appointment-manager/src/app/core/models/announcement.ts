// src/app/core/models/announcement.ts
// הודעות כלליות מהמנהלת לכל הלקוחות.
// רגילה – מוצגת רק באתר. דחופה – מודגשת באתר ונשלחת גם במייל לכל הלקוחות.

/** מצב השליחה במייל: None = רק באתר, Sending = נשלחת ברקע, Sent = הסתיימה */
export type AnnouncementEmailStatus = 'None' | 'Sending' | 'Sent';

/** הודעה להצגה באתר */
export interface AnnouncementResponse {
  id: string;
  title: string;
  body: string;
  isUrgent: boolean;
  createdAt: string;
  /** היום האחרון להצגה (yyyy-MM-dd, כולל). null = עד שתימחק */
  expiresOn: string | null;
}

/** הודעה במסך הניהול, כולל מצב השליחה במייל */
export interface AdminAnnouncementResponse extends AnnouncementResponse {
  updatedAt: string | null;
  /** האם ההודעה מוצגת היום באתר */
  isActive: boolean;
  emailStatus: AnnouncementEmailStatus;
  emailRecipients: number;
  emailSentCount: number;
  emailFailedCount: number;
  emailCompletedAt: string | null;
}

export interface AdminAnnouncementsResponse {
  items: AdminAnnouncementResponse[];
  /** כמה לקוחות יקבלו מייל אם תישלח הודעה דחופה */
  emailRecipientCount: number;
}

export interface CreateAnnouncementRequest {
  title: string;
  body: string;
  isUrgent: boolean;
  expiresOn: string | null;
}

/** עריכה לא משנה דחיפות – שליחה במייל היא פעולה נפרדת */
export interface UpdateAnnouncementRequest {
  title: string;
  body: string;
  expiresOn: string | null;
}

/** אורכים מקסימליים – זהים לשרת (AnnouncementErrors) */
export const ANNOUNCEMENT_TITLE_MAX = 120;
export const ANNOUNCEMENT_BODY_MAX = 2000;
