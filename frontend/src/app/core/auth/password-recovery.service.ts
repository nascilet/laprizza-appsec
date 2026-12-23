import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

export interface PasswordRecoveryResponse {
  message: string;
}

@Injectable({ providedIn: 'root' })
export class PasswordRecoveryService {
  private readonly http = inject(HttpClient);

  requestLink(email: string): Observable<PasswordRecoveryResponse> {
    return this.http.post<PasswordRecoveryResponse>(
      '/api/auth/password-recovery',
      { email }
    );
  }

  resetPassword(
    token: string,
    newPassword: string
  ): Observable<PasswordRecoveryResponse> {
    return this.http.post<PasswordRecoveryResponse>(
      '/api/auth/password-reset',
      { token, newPassword }
    );
  }
}
