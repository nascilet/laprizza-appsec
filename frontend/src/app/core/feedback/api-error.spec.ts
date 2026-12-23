import { HttpErrorResponse } from '@angular/common/http';

import { describeApiError } from './api-error';

function httpError(status: number): HttpErrorResponse {
  return new HttpErrorResponse({
    status,
    error: { message: 'Internal detail that must not be shown' }
  });
}

describe('describeApiError', () => {
  it('should classify each HTTP status without using the server message', () => {
    const cases: [number, string, boolean][] = [
      [0, 'network', true],
      [400, 'validation', false],
      [401, 'unauthorized', false],
      [403, 'forbidden', false],
      [404, 'notFound', false],
      [409, 'conflict', false],
      [500, 'server', true]
    ];

    for (const [status, kind, retryable] of cases) {
      const result = describeApiError(httpError(status));

      expect(result.kind).toBe(kind);
      expect(result.retryable).toBe(retryable);
      expect(result.messageKey).toMatch(/^feedback\.errors\./);
    }
  });

  it('should treat unknown failures as server errors', () => {
    expect(describeApiError(new Error('boom')).kind).toBe('server');
  });
});
