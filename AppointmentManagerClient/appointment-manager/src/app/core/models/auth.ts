/** נתוני כניסה למערכת – נשלחים ב-POST /auth/login */
export interface LoginRequest {
  email: string;
  password: string;
  /** שפת הממשק – השרת שומר אותה כשפה המועדפת (מיילים, צ'אטבוט) */
  language?: string;
}

/** נתוני הרשמה למערכת – נשלחים ב-POST /auth/register */
export interface RegisterRequest {
  fullName: string;
  email: string;
  phoneNumber: string;
  password: string;
  language?: string;
}

/** נתוני התחברות עם Google – נשלחים ב-POST /auth/google */
export interface GoogleLoginRequest {
  idToken: string;
  language?: string;
}

/**
 * תשובת השרת לאחר כניסה/הרשמה מוצלחת.
 * ה-JWT נשמר ב-HttpOnly Cookie בלבד (לא נשלח ל-JavaScript).
 */
export interface AuthResponse {
  /** שם המשתמש המחובר לתצוגה בממשק */
  fullName: string;
  /** תפקיד: 'Admin' = מנהלת, 'Client' = לקוחה */
  role: 'Admin' | 'Client';
}
