import { describe, it, expect } from 'vitest';

import { formatBytes, getStatusLabel, getQueuedReasonLabel, getQueuedReasonShort, moreUnitsLine, storageRowMode } from './labels';
import type { UnitContentStatus } from '@/data/store/contentStatus';

describe('storageRowMode', () => {
  const missing: UnitContentStatus = { state: 'missing' };
  it('hides a placeholder unit (no dir) that is not on the device, so it has no download button', () => {
    expect(storageRowMode({}, missing)).toBe('hidden');
    expect(storageRowMode({}, { state: 'missing', reason: 'removed' })).toBe('hidden');
    expect(storageRowMode({ dir: 'u17-yesterday' }, undefined)).toBe('hidden');
  });
  it('shows a unit the server has no pack for as disabled "soon"', () => {
    expect(storageRowMode({ dir: 'u17-yesterday' }, { state: 'missing', reason: 'unpublished' })).toBe('soon');
  });
  it('keeps downloadable and on-device units normal', () => {
    expect(storageRowMode({ dir: 'u17-yesterday' }, missing)).toBe('normal');
    expect(storageRowMode({ dir: 'u17-yesterday' }, { state: 'missing', reason: 'removed' })).toBe('normal');
    for (const state of ['bundled', 'downloaded', 'downloading', 'queued', 'failed'] as const) {
      expect(storageRowMode({ dir: 'u01-greetings' }, { state })).toBe('normal');
    }
  });
});

describe('moreUnitsLine', () => {
  it('counts the units that have no content yet', () => {
    expect(moreUnitsLine(0)).toBe('');
    expect(moreUnitsLine(1)).toBe('יחידה נוספת בדרך. היא תופיע כאן כשתהיה מוכנה.');
    expect(moreUnitsLine(59)).toBe('עוד 59 יחידות בדרך. הן יופיעו כאן כשיהיו מוכנות.');
  });
});

describe('formatBytes', () => {
  it('formats bytes < 1 MB as whole KB', () => {
    expect(formatBytes(512)).toBe('1 KB');
    expect(formatBytes(860160)).toBe('840 KB');
  });

  it('formats bytes 1-10 MB with one decimal place', () => {
    expect(formatBytes(1048576)).toBe('1.0 MB');
    expect(formatBytes(3355443)).toBe('3.2 MB');
  });

  it('formats bytes >= 10 MB as whole number', () => {
    expect(formatBytes(10485760)).toBe('10 MB');
    expect(formatBytes(41943040)).toBe('40 MB');
  });

  it('formats bytes >= 1024 MB as GB', () => {
    expect(formatBytes(1258291200)).toBe('1.2 GB');
  });

  it('handles zero bytes', () => {
    expect(formatBytes(0)).toBe('0 KB');
  });
});

describe('getStatusLabel', () => {
  it('returns bundled label', () => {
    const status: UnitContentStatus = { state: 'bundled' };
    expect(getStatusLabel(status)).toBe('מובנית באפליקציה');
  });

  it('returns downloaded label with size', () => {
    const status: UnitContentStatus = { state: 'downloaded', bytes: 3355443 };
    expect(getStatusLabel(status)).toBe('במכשיר · 3.2 MB');
  });

  it('returns downloading label', () => {
    const status: UnitContentStatus = { state: 'downloading' };
    expect(getStatusLabel(status)).toBe('מורידים…');
  });

  it('returns queued label', () => {
    const status: UnitContentStatus = { state: 'queued', reason: 'wifi' };
    expect(getStatusLabel(status)).toBe('ממתינה להורדה');
  });

  it('returns missing label', () => {
    const status: UnitContentStatus = { state: 'missing', bytes: 3355443 };
    expect(getStatusLabel(status)).toBe('לא במכשיר · 3.2 MB');
  });

  it('returns failed label', () => {
    const status: UnitContentStatus = { state: 'failed', reason: 'network' };
    expect(getStatusLabel(status)).toBe('ההורדה נכשלה. נסו שוב.');
    expect(getStatusLabel({ state: 'failed', reason: 'verify' })).toBe('הקובץ שירד לא עבר בדיקה, ולכן לא השתמשנו בו. נסו שוב.');
  });
});

describe('getQueuedReasonLabel', () => {
  it('returns full reason labels', () => {
    expect(getQueuedReasonLabel('wifi')).toBe('מחכה ל-Wi-Fi');
    expect(getQueuedReasonLabel('network')).toBe('מחכה לחיבור');
    expect(getQueuedReasonLabel('cap')).toBe('אין מקום לפי המגבלה');
    expect(getQueuedReasonLabel('turn')).toBe('מחכה לתור');
  });

  it('returns default label for unknown reason', () => {
    expect(getQueuedReasonLabel('unknown')).toBe('ממתינה להורדה');
    expect(getQueuedReasonLabel()).toBe('ממתינה להורדה');
  });
});

describe('getQueuedReasonShort', () => {
  it('returns short reason labels', () => {
    expect(getQueuedReasonShort('wifi')).toBe('ל-Wi-Fi');
    expect(getQueuedReasonShort('network')).toBe('לחיבור');
    expect(getQueuedReasonShort('cap')).toBe('אין מקום');
    expect(getQueuedReasonShort('turn')).toBe('לתור');
  });

  it('returns empty string for unknown reason', () => {
    expect(getQueuedReasonShort('unknown')).toBe('');
    expect(getQueuedReasonShort()).toBe('');
  });
});
