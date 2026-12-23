import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

export interface ManagedCustomerUser {
  name: string;
  email: string;
}

export interface ManagedCustomer {
  customerNumber: string;
  userId: string;
  user: ManagedCustomerUser;
  phoneNumber: string;
  dietaryRestrictions: string[];
  dietaryConsent?: { granted: boolean; updatedAt: string | null };
  createdAt: string;
  updatedAt: string;
}

export interface CustomerSearchFilters {
  name?: string;
  email?: string;
  phoneNumber?: string;
}

export interface UpdateManagedCustomer {
  phoneNumber?: string;
  dietaryRestrictions?: string[];
}

export interface CustomerListResponse {
  count: number;
  customers: ManagedCustomer[];
}

@Injectable({
  providedIn: 'root',
})
export class CustomerManagementService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = '/api/customers';

  /**
   * Lista os clientes, permitindo aplicar filtros de pesquisa.
   */
  getCustomers(
    filters: CustomerSearchFilters = {},
  ): Observable<CustomerListResponse> {
    const body: CustomerSearchFilters = {};

    for (const key of ['name', 'email', 'phoneNumber'] as const) {
      const value = filters[key]?.trim();

      if (value) {
        body[key] = value;
      }
    }

    if (Object.keys(body).length === 0) {
      return this.http.get<CustomerListResponse>(this.apiUrl, {
        withCredentials: true,
      });
    }

    // GDP01: os filtros são dados pessoais, por isso não vão no URL.
    return this.http.post<CustomerListResponse>(`${this.apiUrl}/search`, body, {
      withCredentials: true,
    });
  }

  /**
   * Obtém os dados de um cliente pelo seu ID.
   */
  getCustomerById(id: string): Observable<ManagedCustomer> {
    return this.http.get<ManagedCustomer>(
      `${this.apiUrl}/${encodeURIComponent(id)}`,
      {
        withCredentials: true,
      },
    );
  }

  /**
   * Atualiza os dados de um cliente.
   */
  updateCustomer(
    id: string,
    data: UpdateManagedCustomer,
  ): Observable<ManagedCustomer> {
    return this.http.patch<ManagedCustomer>(
      `${this.apiUrl}/${encodeURIComponent(id)}`,
      data,
      {
        withCredentials: true,
      },
    );
  }
}
