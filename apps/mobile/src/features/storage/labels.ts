import type { UnitContentStatus } from '@/data/store/contentStatus';

/**
 * Converts bytes to a human-readable format with LTR wrapping.
 * < 1 MB: whole KB ("850 KB")
 * 1-10 MB: one decimal place ("3.2 MB")
 * >= 10 MB: whole number ("42 MB")
 * >= 1024 MB: GB ("1.2 GB")
 */
export function formatBytes(bytes: number): string {
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${Math.round(kb)} KB`;
  }

  const mb = kb / 1024;
  if (mb < 10) return `${mb.toFixed(1)} MB`;
  if (mb < 1024) return `${Math.round(mb)} MB`;

  const gb = mb / 1024;
  return `${gb.toFixed(1)} GB`;
}

/**
 * Returns the Hebrew label for a unit's download status.
 */
export function getStatusLabel(status: UnitContentStatus): string {
  if (status.state === 'bundled') {
    return 'מובנית באפליקציה';
  }
  if (status.state === 'downloaded') {
    const size = status.bytes ? formatBytes(status.bytes) : '';
    return size ? `במכשיר · ${size}` : 'במכשיר';
  }
  if (status.state === 'downloading') {
    return 'מורידים…';
  }
  if (status.state === 'queued') {
    return 'ממתינה להורדה';
  }
  if (status.state === 'missing') {
    const size = status.bytes ? formatBytes(status.bytes) : '';
    return size ? `לא במכשיר · ${size}` : 'לא במכשיר';
  }
  if (status.state === 'failed') {
    return status.reason === 'verify' ? 'הקובץ שירד לא עבר בדיקה, ולכן לא השתמשנו בו. נסו שוב.' : 'ההורדה נכשלה. נסו שוב.';
  }
  return '';
}

/**
 * Returns the Hebrew label for a queued reason (full form).
 */
export function getQueuedReasonLabel(reason?: string): string {
  if (!reason) return 'ממתינה להורדה';
  switch (reason) {
    case 'wifi':
      return 'מחכה ל-Wi-Fi';
    case 'network':
      return 'מחכה לחיבור';
    case 'cap':
      return 'אין מקום לפי המגבלה';
    case 'turn':
      return 'מחכה לתור';
    default:
      return 'ממתינה להורדה';
  }
}

/**
 * Returns the short form of a queued reason (for Learn screen badge).
 */
export function getQueuedReasonShort(reason?: string): string {
  if (!reason) return '';
  switch (reason) {
    case 'wifi':
      return 'ל-Wi-Fi';
    case 'network':
      return 'לחיבור';
    case 'cap':
      return 'אין מקום';
    case 'turn':
      return 'לתור';
    default:
      return '';
  }
}

/**
 * How the storage screen shows a unit:
 *  - `normal`: on the device, being fetched or waiting, failed, or downloadable (its pack exists or is not known to be missing);
 *  - `soon`: the unit has content in the course but the server has no pack for it yet: a disabled row labelled "בקרוב";
 *  - `hidden`: a course placeholder with no content at all (no `dir` in course.yaml; counted in the "more units are coming" line).
 * A placeholder is never offered for download: there is nothing to fetch, so the button used to do nothing.
 */
export type StorageRowMode = 'normal' | 'soon' | 'hidden';

export function storageRowMode(unit: { dir?: string }, status: UnitContentStatus | undefined): StorageRowMode {
  if (!status) return 'hidden';
  if (status.state !== 'missing') return 'normal';
  if (!unit.dir) return 'hidden';
  return status.reason === 'unpublished' ? 'soon' : 'normal';
}

/** The short label of a unit that cannot be downloaded yet. */
export const SOON_LABEL = 'בקרוב';

/** The line under the list: how many course units have no content yet (empty when none). */
export function moreUnitsLine(count: number): string {
  if (count <= 0) return '';
  return count === 1 ? 'יחידה נוספת בדרך. היא תופיע כאן כשתהיה מוכנה.' : `עוד ${count} יחידות בדרך. הן יופיעו כאן כשיהיו מוכנות.`;
}
