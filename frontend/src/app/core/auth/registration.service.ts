import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, tap } from 'rxjs';

import { CsrfTokenService } from './csrf.interceptor';

export interface GoogleRegistrationIdentity {
  name: string;
  email: string;
}

export interface LocalRegistration {
  name: string;
  email: string;
  password: string;
  phoneNumber: string;
}

/**
 * Customer self-registration (AA01, AA02, AA03).
 * Components never call the registration endpoints directly (ADR-0011).
 */
@Injectable({ providedIn: 'root' })
export class RegistrationService {
  private readonly http = inject(HttpClient);
  private readonly csrf = inject(CsrfTokenService);

  registerLocal(data: LocalRegistration): Observable<unknown> {
    return this.http.post(
      '/api/auth/register',
      { ...data, dietaryRestrictions: [] },
      { withCredentials: true }
    );
  }

  /** Identity verified by the backend for a pending Google registration. */
  getGoogleRegistrationIdentity(): Observable<GoogleRegistrationIdentity> {
    return this.http.get<GoogleRegistrationIdentity>(
      '/api/auth/google/registration',
      { withCredentials: true }
    );
  }

  /**
   * Creates the active Customer account and signs the user in: the provider
   * already verified the identity, so no activation invitation is needed.
   */
  completeGoogleRegistration(phoneNumber: string): Observable<unknown> {
    return this.http.post(
      '/api/auth/google/registration',
      { phoneNumber },
      { withCredentials: true }
    ).pipe(
      // A new session starts, as after a local login.
      tap(() => this.csrf.clear())
    );
  }
}
