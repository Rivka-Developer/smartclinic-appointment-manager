import { Dictionary } from '../i18n/he';

const STATUS_CLASS: Record<string, string> = {
  Scheduled: 'badge-success',
  Cancelled: 'badge-danger',
  Completed: 'badge-muted'
};


export function statusClass(status: string): string {
  return STATUS_CLASS[status] ?? '';
}

/** שם הסטטוס בשפה הנוכחית (מהמילון status) */
export function statusLabel(status: string, t: Dictionary): string {
  return (t.status as Record<string, string>)[status] ?? status;
}
