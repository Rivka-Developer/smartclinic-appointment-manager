import { AppointmentResponse } from './appointment';

/** נתוני לקוח בסיסיים לתצוגה ברשימת הלקוחות */
export interface UserResponse {
  /** מזהה ייחודי של המשתמש (GUID) */
  id: string;
  /** שם מלא */
  fullName: string;
  /** מספר טלפון */
  phoneNumber: string;
  /** כתובת מייל */
  email: string;
  /** תפקיד: 'Client' = נרשמה בעצמה | 'ManagedClient' = הוזנה על ידי המנהלת וטרם נרשמה */
  role: string;
  /** סה"כ תורים שנקבעו בעבר */
  totalAppointments: number;
}

/** בקשת המנהלת להוסיף לקוחה מראש – רק לקוחה שנוספה כך יכולה להירשם בעצמה */
export interface CreateClientRequest {
  /** שם מלא */
  fullName: string;
  /** מספר טלפון (ספרות בלבד) – המפתח לזיהוי הלקוחה בהרשמה */
  phoneNumber: string;
}

/** נתוני לקוח כולל היסטוריית התורים המלאה שלו */
export interface UserHistoryResponse {
  /** מזהה ייחודי של המשתמש (GUID) */
  id: string;
  /** שם מלא */
  fullName: string;
  /** מספר טלפון */
  phoneNumber: string;
  /** כתובת מייל */
  email: string;
  /** רשימת כל התורים של המשתמש (עבר + עתיד) */
  appointments: AppointmentResponse[];
}
