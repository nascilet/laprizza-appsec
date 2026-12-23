
import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';

import {
  catchError,
  finalize,
  map,
  Observable,
  of,
  switchMap,
  tap,
  throwError
} from 'rxjs';

import { CsrfTokenService } from './csrf.interceptor';

export interface AuthUser {
  id: string;
  name: string | null;
  email: string;
  roles: string[];
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface GoogleLinkResponse {
  authorizationUrl: string;
}

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly csrf = inject(CsrfTokenService);

  private readonly currentUser = signal<AuthUser | null>(null);
  private readonly checking = signal(false);

  readonly user = this.currentUser.asReadonly();
  readonly loading = this.checking.asReadonly();

  readonly authenticated = () =>
    this.user() !== null;

  checkSession(): Observable<boolean> {
    this.checking.set(true);

    return this.http.get<AuthUser>(
      '/api/users/me',
      {
        withCredentials: true
      }
    ).pipe(
      tap(user => {
        this.currentUser.set(user);
      }),
      map(() => true),
      catchError(() => {
        this.clearLocalState();
        return of(false);
      }),
      finalize(() => {
        this.checking.set(false);
      })
    );
  }

  // WEB02: the signed-in user changes their own name (the email identifies
  // the account and does not change here). The new name shows at once.
  updateMyName(name: string): Observable<AuthUser> {
    return this.http.patch<AuthUser>(
      '/api/users/me',
      { name },
      { withCredentials: true }
    ).pipe(
      tap(user => this.currentUser.set(user))
    );
  }

  login(
    credentials: LoginCredentials
  ): Observable<boolean> {
    this.csrf.clear();

    return this.http.post(
      '/api/auth/login',
      credentials,
      {
        withCredentials: true
      }
    ).pipe(
      switchMap(() => this.checkSession()),
      catchError(error => {
        this.clearLocalState();
        return throwError(() => error);
      })
    );
  }

  startGoogleLogin(): void {
    window.location.assign('/api/auth/google');
  }

  linkGoogleAccount(): Observable<GoogleLinkResponse> {
    // O interceptor adiciona automaticamente o
    // X-CSRF-Token a este pedido POST.
    return this.http.post<GoogleLinkResponse>(
      '/api/auth/google/link',
      {},
      {
        withCredentials: true
      }
    );
  }

  logout(): Observable<boolean> {
    // O interceptor adiciona automaticamente
    // o X-CSRF-Token a este pedido.
    return this.http.post(
      '/api/auth/logout',
      {},
      {
        withCredentials: true
      }
    ).pipe(
      tap(() => {
        this.clearLocalState();
      }),
      map(() => true),
      catchError(error => {
        if (error.status === 401) {
          this.clearLocalState();
          return of(true);
        }

        return throwError(() => error);
      })
    );
  }

  clearLocalState(): void {
    this.currentUser.set(null);
    this.csrf.clear();
  }

  getGoogleLinkStatus(): Observable<{ linked: boolean }> {
    return this.http.get<{ linked: boolean }>(
      '/api/auth/google/status',
      {
        withCredentials: true
      }
    );
  }

}
