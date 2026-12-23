import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

/**
 * Account activation through an invitation token (AA07).
 */
@Injectable({ providedIn: 'root' })
export class AccountActivationService {
  private readonly http = inject(HttpClient);

  acceptInvitation(token: string): Observable<unknown> {
    return this.http.post(
      '/api/invitations/accept',
      { token },
      { withCredentials: true }
    );
  }
}
