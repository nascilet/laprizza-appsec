import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

/**
 * Representa um utilizador apresentado na área de gestão.
 * Não inclui passwordHash, porque a API não o devolve nestas operações.
 */
export interface ManagedUser {
  id: string;
  name: string;
  email: string;
  roles: string[];
  active: boolean;
  activatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Resposta da listagem de utilizadores. */
export interface UserListResponse {
  count: number;
  users: ManagedUser[];
}

/** Dados necessários para atualizar as roles de um utilizador. */
export interface UpdateUserRoles {
  roles: string[];
  /** Creates the customer record when the Customer role is added to an account without one. */
  phoneNumber?: string;
}

/** Dados necessários para alterar o estado de uma conta. */
export interface UpdateUserStatus {
  active: boolean;
}

@Injectable({
  providedIn: 'root',
})
export class UserManagementService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = '/api/users';

  /**
   * Lista todos os utilizadores.
   */
  getUsers(): Observable<UserListResponse> {
    return this.http.get<UserListResponse>(this.apiUrl, {
      withCredentials: true,
    });
  }

  /**
   * Obtém os dados de um utilizador pelo seu ID.
   */
  getUserById(id: string): Observable<ManagedUser> {
    return this.http.get<ManagedUser>(
      `${this.apiUrl}/${encodeURIComponent(id)}`,
      {
        withCredentials: true,
      },
    );
  }

  /**
   * Atualiza as roles de um utilizador.
   */
  updateUserRoles(
    id: string,
    data: UpdateUserRoles,
  ): Observable<ManagedUser> {
    return this.http.patch<ManagedUser>(
      `${this.apiUrl}/${encodeURIComponent(id)}/roles`,
      data,
      {
        withCredentials: true,
      },
    );
  }

  /**
   * Ativa ou desativa a conta de um utilizador.
   */
  updateUserStatus(
    id: string,
    data: UpdateUserStatus,
  ): Observable<ManagedUser> {
    return this.http.patch<ManagedUser>(
      `${this.apiUrl}/${encodeURIComponent(id)}/status`,
      data,
      {
        withCredentials: true,
      },
    );
  }
}
