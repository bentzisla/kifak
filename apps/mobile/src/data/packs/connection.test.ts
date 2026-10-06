import { describe, expect, it } from 'vitest';

import { downloadGate } from './connection';

describe('downloadGate', () => {
  it('lets Wi-Fi or ethernet download, whatever the cellular preference', () => {
    expect(downloadGate('unmetered', { allowCellular: false })).toEqual({ ok: true });
    expect(downloadGate('unmetered', { allowCellular: true })).toEqual({ ok: true });
  });

  it('keeps mobile data waiting for Wi-Fi unless the learner allowed it or confirmed this download', () => {
    expect(downloadGate('metered', { allowCellular: false })).toEqual({ ok: false, reason: 'wifi' });
    expect(downloadGate('metered', { allowCellular: false, force: false })).toEqual({ ok: false, reason: 'wifi' });
    expect(downloadGate('metered', { allowCellular: true })).toEqual({ ok: true });
    expect(downloadGate('metered', { allowCellular: false, force: true })).toEqual({ ok: true });
  });

  it('never downloads offline, not even when forced', () => {
    expect(downloadGate('offline', { allowCellular: true })).toEqual({ ok: false, reason: 'network' });
    expect(downloadGate('offline', { allowCellular: true, force: true })).toEqual({ ok: false, reason: 'network' });
  });
});
