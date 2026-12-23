import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

/**
 * Dados do utilizador associados ao perfil de cliente.
 */
export interface CustomerAccountUser {
  name: string;
  email: string;
}

export interface CustomerAddress {
  street: string;
  city: string;
  postalCode: string;
}

/**
 * Consentimento opcional de marketing (GDP01, AA07): nunca é concedido por
 * omissão e só o próprio cliente o altera. `updatedAt` é a data da última
 * decisão (null se o cliente nunca decidiu).
 */
export interface MarketingConsent {
  granted: boolean;
  updatedAt: string | null;
}

/**
 * Consentimento explícito para guardar restrições alimentares, que podem
 * revelar dados de saúde (GDP01). Retirá-lo elimina as restrições.
 */
export type DietaryConsent = MarketingConsent;

/**
 * Representa o perfil de cliente autenticado.
 */
export interface CustomerProfile {
  customerNumber: string;
  userId: string;
  phoneNumber: string;
  dietaryRestrictions: string[];
  addresses: CustomerAddress[];
  marketingConsent: MarketingConsent;
  dietaryConsent?: DietaryConsent;
  user: CustomerAccountUser;
}

/**
 * Dados que podem ser atualizados pelo próprio cliente.
 *
 * O nome e o email não são editáveis nesta funcionalidade.
 */
export interface UpdateCustomerProfile {
  phoneNumber?: string;
  dietaryRestrictions?: string[];
  dietaryConsent?: boolean;
  addresses?: CustomerAddress[];
}

@Injectable({
  providedIn: 'root',
})
export class CustomerAccountService {
  private readonly http = inject(HttpClient);

  private readonly apiUrl = '/api/customers/me';

  /**
   * Obtém o perfil do cliente associado ao utilizador autenticado.
   */
  getMyProfile(): Observable<CustomerProfile> {
    return this.http.get<CustomerProfile>(this.apiUrl, {
      withCredentials: true,
    });
  }

  /**
   * Atualiza os dados editáveis do perfil do cliente autenticado.
   */
  updateMyProfile(
    data: UpdateCustomerProfile,
  ): Observable<CustomerProfile> {
    return this.http.patch<CustomerProfile>(this.apiUrl, data, {
      withCredentials: true,
    });
  }

  /**
   * Concede ou retira o consentimento de marketing do cliente autenticado.
   */
  updateMyMarketingConsent(granted: boolean): Observable<CustomerProfile> {
    return this.http.put<CustomerProfile>(
      `${this.apiUrl}/marketing-consent`,
      { granted },
      { withCredentials: true },
    );
  }
}
