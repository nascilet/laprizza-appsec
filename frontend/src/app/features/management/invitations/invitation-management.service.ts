
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

/** Estados possíveis de um convite. */
export type InvitationStatus =
  | 'pending'
  | 'expired'
  | 'used'
  | 'revoked';

/** Representa um convite apresentado na área de gestão. */
export interface Invitation {
  id: string;
  userId: string;
  email: string;
  status: InvitationStatus;
  expiresAt: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  usedAt: string | null;
  revokedAt: string | null;
}

/** Resposta da listagem de convites. */
export interface InvitationListResponse {
  success: boolean;
  data: Invitation[];
}

/** Resposta das operações sobre convites. */
export interface InvitationActionResponse {
  success: boolean;
  message: string;
  data: unknown;
}

@Injectable({
  providedIn: 'root',
})
export class InvitationManagementService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = '/api/invitations';

  /**
   * Lista todos os convites.
   */
  getInvitations(): Observable<InvitationListResponse> {
    return this.http.get<InvitationListResponse>(this.apiUrl, {
      withCredentials: true,
    });
  }

  /**
   * Reenvia um convite.
   */
  resendInvitation(
    id: string,
  ): Observable<InvitationActionResponse> {
    return this.http.post<InvitationActionResponse>(
      `${this.apiUrl}/${encodeURIComponent(id)}/resend`,
      {},
      {
        withCredentials: true,
      },
    );
  }

  /**
   * Revoga um convite pendente.
   */
  revokeInvitation(
    id: string,
  ): Observable<InvitationActionResponse> {
    return this.http.patch<InvitationActionResponse>(
      `${this.apiUrl}/${encodeURIComponent(id)}/revoke`,
      {},
      {
        withCredentials: true,
      },
    );
  }
}
