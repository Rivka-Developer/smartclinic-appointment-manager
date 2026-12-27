// src/app/core/models/feedback.ts
// פנייה מפס "האתר בהרצה" – נשלחת לשרת ומשם במייל לתמיכה.

export type FeedbackType = 'Bug' | 'Problem' | 'Suggestion';

export interface FeedbackRequest {
  type: FeedbackType;
  message: string;
  contactName?: string;
  contactEmail?: string;
  pageUrl: string;
  language: string;
  /** מלכודת לבוטים – תמיד ריק אצל אדם */
  website?: string;
}
