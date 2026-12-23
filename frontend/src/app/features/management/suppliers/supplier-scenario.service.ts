import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

export type ScenarioSource = 'MANUAL' | 'LLM_ASSISTED' | 'SUPPLIER_QUOTE';

export interface SupplierOffer {
  supplierId: string;
  productId: string;
  priceEur: number;
  stockUnits: number;
  leadTimeDays: number;
  supplyLimit: number | null;
  pricePerStockUnit: number;
  simulated: boolean;
}

export interface SupplierScenario {
  id: string | null;
  name: string;
  source: ScenarioSource;
  simulated: boolean;
  version: number;
  confirmed: boolean;
  confirmedAt: string | null;
  confirmedBy: string | null;
  supplierIds: string[];
  products: {
    productId: string;
    hasConfiguredSupplier: boolean;
    offers: SupplierOffer[];
  }[];
  productsWithoutOffers: string[];
}

export interface Supplier {
  id: string;
  name: string | null;
}

// Name of a supplier, or its identifier when it has no name.
export function supplierLabel(suppliers: ReadonlyMap<string, string | null>, id: string): string {
  return suppliers.get(id) || id;
}

export interface ScenarioPreview {
  scenario: SupplierScenario;
  suppliers: { id: string; name: string | null; isNew: boolean }[];
}

interface ScenarioListResponse {
  count: number;
  scenarios: SupplierScenario[];
}

// WEB07 REST API: /api/supplier-scenarios (Manager only).
// A supplier JSON document is previewed first and only saved after the
// Manager explicitly confirms it; an invalid one never replaces a valid one.
@Injectable({
  providedIn: 'root'
})
export class SupplierScenarioService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/supplier-scenarios';

  list(): Observable<SupplierScenario[]> {
    return this.http
      .get<ScenarioListResponse>(this.baseUrl)
      .pipe(map(response => response.scenarios));
  }

  get(id: string): Observable<SupplierScenario> {
    return this.http.get<SupplierScenario>(this.url(id));
  }

  preview(scenario: unknown): Observable<ScenarioPreview> {
    return this.http.post<ScenarioPreview>(`${this.baseUrl}/preview`, { scenario });
  }

  confirm(scenario: unknown): Observable<SupplierScenario> {
    return this.http.post<SupplierScenario>(this.baseUrl, { confirmed: true, scenario });
  }

  // Supplier names, used to show a name instead of the supplier identifier.
  suppliers(): Observable<Supplier[]> {
    return this.http
      .get<{ suppliers: Supplier[] }>('/api/suppliers')
      .pipe(map(response => response.suppliers));
  }

  exportProducts(): Observable<unknown> {
    return this.http.get('/api/planning-exports/products');
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(this.url(id));
  }

  private url(id: string): string {
    return `${this.baseUrl}/${encodeURIComponent(id)}`;
  }
}
