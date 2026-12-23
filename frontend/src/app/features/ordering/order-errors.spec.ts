import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';

import { describeOrderError } from './order-errors';

const http = (status: number, error: unknown) => new HttpErrorResponse({ status, error });

// WEB08: rejected orders are explained with the stable codes of the API.
describe('describeOrderError', () => {
  it('reads the code of a validation error from its details', () => {
    expect(describeOrderError(http(400, { details: [{ path: 'fulfilment.markerCode', code: 'MARKER_INVALID' }] })))
      .toEqual({ messageKey: 'ordering.errors.MARKER_INVALID', markerField: true });
  });

  it('reads the code of a conflict and marks marker errors', () => {
    expect(describeOrderError(http(409, { code: 'MARKER_IN_USE' })))
      .toEqual({ messageKey: 'ordering.errors.MARKER_IN_USE', markerField: true });
  });

  it('explains catalogue problems outside the marker field', () => {
    expect(describeOrderError(http(400, { details: [{ code: 'SIZE_UNAVAILABLE' }] })))
      .toEqual({ messageKey: 'ordering.errors.SIZE_UNAVAILABLE', markerField: false });
  });

  it.each([
    [0, 'NETWORK'],
    [429, 'TOO_MANY_REQUESTS'],
    [403, 'CLIENTS_ONLY'],
    [401, 'SESSION_EXPIRED'],
    [400, 'INVALID_ORDER'],
    [500, 'SERVER']
  ])('explains status %s without a known code', (status, key) => {
    expect(describeOrderError(http(status, { code: 'SOMETHING_ELSE' })).messageKey).toBe(`ordering.errors.${key}`);
  });
});
