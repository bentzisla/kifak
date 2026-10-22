import { describe, expect, it } from 'vitest';

import { ApiRequestError } from '../account/api';
import { actionErrorText, copy } from './copy';
import { failureOf } from './errors';

describe('failureOf', () => {
  it('maps the backend\'s 400 invalid_name (PATCH /v1/me) to name_invalid, and its Hebrew line says what to do', () => {
    const e = new ApiRequestError('client', 400, 'invalid_name');
    expect(failureOf(e)).toBe('name_invalid');
    expect(actionErrorText('name_invalid')).toBe(copy.nameInvalid);
    expect(copy.nameInvalid).toBe('בשם צריך להיות לפחות אות או ספרה אחת. {נסה|נסי} שם אחר.');
  });

  it('keeps the other client codes as they were', () => {
    expect(failureOf(new ApiRequestError('client', 409, 'handle_taken'))).toBe('handle_taken');
    expect(failureOf(new ApiRequestError('client', 409, 'handle_required'))).toBe('handle_required');
    expect(failureOf(new ApiRequestError('client', 400, 'bad_request'))).toBe('other');
    expect(failureOf(new ApiRequestError('client', 404, 'not_found'))).toBe('not_found');
    expect(failureOf(new ApiRequestError('server', 429, 'rate_limited'))).toBe('rate');
  });
});
