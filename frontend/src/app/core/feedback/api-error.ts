import { HttpErrorResponse } from '@angular/common/http';

export type ApiErrorKind =
  | 'network'
  | 'validation'
  | 'unauthorized'
  | 'forbidden'
  | 'notFound'
  | 'conflict'
  | 'server';

export interface ApiError {
  kind: ApiErrorKind;
  // Generic translation key; pages may show a more specific message.
  messageKey: string;
  // Only connection and server failures are worth retrying unchanged.
  retryable: boolean;
}

// WEB04: classifies an API failure without exposing its technical details.
export function describeApiError(error: unknown): ApiError {
  const status = error instanceof HttpErrorResponse ? error.status : -1;

  if (status === 0) {
    return { kind: 'network', messageKey: 'feedback.errors.network', retryable: true };
  }

  if (status === 400) {
    return { kind: 'validation', messageKey: 'feedback.errors.validation', retryable: false };
  }

  if (status === 401) {
    return { kind: 'unauthorized', messageKey: 'feedback.errors.unauthorized', retryable: false };
  }

  if (status === 403) {
    return { kind: 'forbidden', messageKey: 'feedback.errors.forbidden', retryable: false };
  }

  if (status === 404) {
    return { kind: 'notFound', messageKey: 'feedback.errors.notFound', retryable: false };
  }

  if (status === 409) {
    return { kind: 'conflict', messageKey: 'feedback.errors.conflict', retryable: false };
  }

  return { kind: 'server', messageKey: 'feedback.errors.server', retryable: true };
}

// The problems the back end reported for a rejected request (validation
// `details`, planning `problems`), so a form can explain what to correct.
export function apiErrorDetails(error: unknown): string[] {
  if (!(error instanceof HttpErrorResponse) || !error.error || typeof error.error !== 'object') {
    return [];
  }

  const body = error.error as { details?: unknown; problems?: unknown };
  const list = Array.isArray(body.details) ? body.details : Array.isArray(body.problems) ? body.problems : [];

  return list
    .map(item => (typeof item === 'string' ? item : (item as { message?: unknown })?.message))
    .filter((item): item is string => typeof item === 'string' && item.length > 0);
}

// The machine-readable code of an AI service error (AI05), when present.
export function apiErrorCode(error: unknown): string | null {
  if (error instanceof HttpErrorResponse && error.error && typeof error.error === 'object') {
    const code = (error.error as { code?: unknown }).code;
    return typeof code === 'string' ? code : null;
  }

  return null;
}
