
import {
  HttpErrorResponse,
  HttpInterceptorFn,
  HttpClient
} from '@angular/common/http';

import {
  inject,
  Injectable
} from '@angular/core';

import {
  catchError,
  map,
  of,
  shareReplay,
  switchMap,
  throwError
} from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class CsrfTokenService {
  private readonly http = inject(HttpClient);

  private tokenRequest$?: ReturnType<
    CsrfTokenService['requestToken']
  >;

  private requestToken() {
    return this.http.get<{ csrfToken: string }>(
      '/api/auth/csrf',
      {
        withCredentials: true
      }
    ).pipe(
      map(response => {
        if (!response.csrfToken) {
          throw new Error('CSRF token em falta.');
        }

        return response.csrfToken;
      }),
      shareReplay({
        bufferSize: 1,
        refCount: false
      })
    );
  }

  getToken() {
    if (!this.tokenRequest$) {
      this.tokenRequest$ = this.requestToken();
    }

    return this.tokenRequest$.pipe(
      catchError(error => {
        this.clear();

        return throwError(() => error);
      })
    );
  }

  clear(): void {
    this.tokenRequest$ = undefined;
  }
}

export const csrfInterceptor: HttpInterceptorFn = (
  request,
  next
) => {
  const csrf = inject(CsrfTokenService);

  const method = request.method.toUpperCase();

  const requiresCsrf = [
    'POST',
    'PUT',
    'PATCH',
    'DELETE'
  ].includes(method);

  const isApiRequest =
    request.url.startsWith('/api/');

  const path = request.url.split('?')[0];

  // Estes pedidos são feitos antes de existir
  // uma sessão LaPrizza autenticada.
  //
  // O registo Google usa uma identidade
  // temporária verificada pelo backend.
  const isPublicAuthRequest = [
    '/api/auth/login',
    '/api/auth/register',
    '/api/auth/google/registration',
    '/api/invitations/accept',
    '/api/auth/password-recovery',
    '/api/auth/password-reset'
  ].includes(path);

  const isCsrfEndpoint =
    path === '/api/auth/csrf';

  // WEB08 / ADR-0028: guests order without a session. These endpoints take an
  // optional session: with one, the CSRF token is sent as usual; without one
  // there is no token to get, and the back end does not ask for it.
  const isOptionalSessionRequest = [
    '/api/orders',
    '/api/orders/quote'
  ].includes(path);

  const withCredentials = request.clone({
    withCredentials: true
  });

  if (
    !isApiRequest ||
    !requiresCsrf ||
    isPublicAuthRequest ||
    isCsrfEndpoint
  ) {
    return next(
      isApiRequest ? withCredentials : request
    );
  }

  if (isOptionalSessionRequest) {
    return csrf.getToken().pipe(
      map(token => withCredentials.clone({ setHeaders: { 'X-CSRF-Token': token } })),
      catchError(error => {
        if (error instanceof HttpErrorResponse && error.status === 401) {
          return of(withCredentials);
        }

        return throwError(() => error);
      }),
      switchMap(secured => next(secured).pipe(
        catchError(error => {
          if (error instanceof HttpErrorResponse && [401, 403].includes(error.status)) {
            csrf.clear();
          }

          return throwError(() => error);
        })
      ))
    );
  }

  return csrf.getToken().pipe(
    switchMap(token => {
      const securedRequest =
        withCredentials.clone({
          setHeaders: {
            'X-CSRF-Token': token
          }
        });

      return next(securedRequest);
    }),
    catchError(error => {
      if (
        error instanceof HttpErrorResponse &&
        [401, 403].includes(error.status)
      ) {
        csrf.clear();
      }

      return throwError(() => error);
    })
  );
};
