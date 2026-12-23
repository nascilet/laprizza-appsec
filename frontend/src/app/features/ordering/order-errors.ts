import { HttpErrorResponse } from '@angular/common/http';

// WEB08: explains a rejected quote or submission with the stable codes of the
// order API (BCK12). Validation errors carry the code in `details[].code`;
// conflicts carry it in `code`.

const KNOWN_CODES = new Set([
  'MARKER_INVALID',
  'MARKER_NOT_ALLOWED',
  'MARKER_IN_USE',
  'ITEM_NOT_PIZZA',
  'PIZZA_CONFIGURATION_INVALID',
  'SIZE_UNAVAILABLE',
  'DOUGH_UNITS_MISSING',
  'QUANTITY_INVALID',
  'TOO_MANY_PIZZAS',
  'IDEMPOTENCY_KEY_REUSED'
]);

export interface OrderError {
  // Translation key under ordering.errors.
  messageKey: string;
  // True when the error is about the delivery marker field.
  markerField: boolean;
}

export function orderErrorCode(error: unknown): string | null {
  if (!(error instanceof HttpErrorResponse) || !error.error || typeof error.error !== 'object') {
    return null;
  }

  const body = error.error as { code?: unknown; details?: { code?: unknown }[] };
  const detail = Array.isArray(body.details)
    ? body.details.map(item => item?.code).find(code => typeof code === 'string')
    : undefined;
  const code = typeof detail === 'string' ? detail : body.code;

  return typeof code === 'string' ? code : null;
}

export function describeOrderError(error: unknown): OrderError {
  const status = error instanceof HttpErrorResponse ? error.status : -1;
  const code = orderErrorCode(error);

  if (code && KNOWN_CODES.has(code)) {
    return { messageKey: `ordering.errors.${code}`, markerField: code.startsWith('MARKER_') };
  }

  if (status === 0) {
    return { messageKey: 'ordering.errors.NETWORK', markerField: false };
  }

  if (status === 429) {
    return { messageKey: 'ordering.errors.TOO_MANY_REQUESTS', markerField: false };
  }

  if (status === 403) {
    return { messageKey: 'ordering.errors.CLIENTS_ONLY', markerField: false };
  }

  if (status === 401) {
    return { messageKey: 'ordering.errors.SESSION_EXPIRED', markerField: false };
  }

  if (status === 400) {
    return { messageKey: 'ordering.errors.INVALID_ORDER', markerField: false };
  }

  return { messageKey: 'ordering.errors.SERVER', markerField: false };
}
