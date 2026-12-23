import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { toProductParams } from '../products/product.service';

export type CatalogueAvailability =
  | 'AVAILABLE'
  | 'PARTIALLY_AVAILABLE'
  | 'UNAVAILABLE';

export interface CatalogueEntry {
  id: string;
  name: string;
  description: string;
  category: { code: string; name: string } | null;
  isPredefinedPizza: boolean;
  // Versioned address of the product picture, or null.
  imageUrl?: string | null;
  // Small version of the picture for lists (WEB08), or null.
  thumbnailUrl?: string | null;
  // Null for predefined pizzas: their price depends on the size.
  price: number | null;
  allergens: { code: string; name: string; euCode?: string | null }[];
  // Only for predefined pizzas.
  availability?: CatalogueAvailability;
  defaultConfiguration?: {
    productId: string;
    name: string | null;
    pizzaComponentType: string | null;
  }[];
  availableSizes?: { code: string; name: string; price: number }[];
  unavailableSizes?: { code: string; name: string }[];
}

export interface CatalogueFilters {
  name?: string;
  categoryCode?: string;
  limit?: number;
  skip?: number;
}

interface CatalogueListResponse {
  count: number;
  products: CatalogueEntry[];
}

// BCK11 REST API: /api/catalogue/products (read only).
// Shows the active products offered for sale, as customers see them.
@Injectable({
  providedIn: 'root'
})
export class CatalogueService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/catalogue/products';

  search(filters: CatalogueFilters = {}): Observable<CatalogueEntry[]> {
    return this.http
      .get<CatalogueListResponse>(this.baseUrl, {
        params: toProductParams(filters)
      })
      .pipe(map(response => response.products));
  }

  get(id: string): Observable<CatalogueEntry> {
    return this.http.get<CatalogueEntry>(`${this.baseUrl}/${encodeURIComponent(id)}`);
  }
}
