import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { Product } from '../products/product.service';

export interface NewPredefinedPizza {
  name: string;
  description: string;
  categoryCode: string;
  allergenCodes: string[];
  components: string[];
}

export interface DefaultConfigurationComponent {
  productId: string;
  name: string | null;
  active: boolean;
  pizzaComponentType: {
    code: string;
    name: string;
    assemblyOrder: number;
  } | null;
}

export interface DefaultConfiguration {
  predefinedPizzaId: string;
  name: string;
  components: DefaultConfigurationComponent[];
}

// Why a component prevents a pizza size from being offered (domain rule 4.5).
export type UnavailabilityReason =
  | 'COMPONENT_MISSING'
  | 'COMPONENT_INACTIVE'
  | 'SIZE_NOT_CONFIGURED'
  | 'INSUFFICIENT_STOCK';

export interface SizeProblem {
  componentId: string;
  componentName: string | null;
  reason: UnavailabilityReason;
}

export interface AvailableSizes {
  predefinedPizzaId: string;
  count: number;
  // Price derived from the components for each size (domain 3.10).
  availablePizzaSizes: { code: string; name: string; price: number }[];
  unavailablePizzaSizes: { code: string; name: string; problems: SizeProblem[] }[];
}

// BCK10 REST API: /api/predefined-pizzas (Manager only).
// The list, the details and activation use the product API, because a
// predefined pizza is a product with a default pizza configuration.
@Injectable({
  providedIn: 'root'
})
export class PredefinedPizzaService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/predefined-pizzas';

  create(pizza: NewPredefinedPizza): Observable<Product> {
    return this.http.post<Product>(this.baseUrl, pizza);
  }

  defaultConfiguration(id: string): Observable<DefaultConfiguration> {
    return this.http.get<DefaultConfiguration>(
      `${this.url(id)}/default-configuration`
    );
  }

  updateDefaultConfiguration(
    id: string,
    components: string[]
  ): Observable<DefaultConfiguration> {
    return this.http.put<DefaultConfiguration>(
      `${this.url(id)}/default-configuration`,
      { components }
    );
  }

  availableSizes(id: string): Observable<AvailableSizes> {
    return this.http.get<AvailableSizes>(`${this.url(id)}/available-sizes`);
  }

  private url(id: string): string {
    return `${this.baseUrl}/${encodeURIComponent(id)}`;
  }
}
