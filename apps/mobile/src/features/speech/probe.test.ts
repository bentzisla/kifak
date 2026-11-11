import { describe, expect, it } from 'vitest';

import { probe } from './probe';

describe('probe', () => {
  it('returns the locales a service lists', async () => {
    const p = await probe({ getSupportedLocales: async () => ({ locales: ['ar-JO'], installedLocales: [] }) }, 'svc');
    expect(p).toEqual({ service: 'svc', locales: ['ar-JO'], installed: [] });
  });

  it('gives up on a service that never answers (audit PLY-04)', async () => {
    const p = await probe({ getSupportedLocales: () => new Promise(() => {}) }, undefined, 20);
    expect(p.locales).toEqual([]);
    expect(p.error).toMatch(/no answer in 20 ms/);
  });

  it('reports a service that throws', async () => {
    const p = await probe({ getSupportedLocales: async () => Promise.reject(new Error('boom')) });
    expect(p.error).toMatch(/boom/);
  });
});
