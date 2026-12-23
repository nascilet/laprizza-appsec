import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { EMPTY, expand, map, Observable, reduce } from 'rxjs';

export interface ComponentSizeConfiguration {
  pizzaSizeCode: string;
  price: number;
  stockUnitsConsumed: number | null;
}

export type ProductionMode = 'INTERNAL' | 'PURCHASED';

// Measure in which a product's stock units are counted (fixed list, as in
// the back end). Informative only: no conversion is made between measures.
export type MeasurementUnit = 'UNIT' | 'G' | 'ML';

// Grams and millilitres avoid fractions (1 kg = 1000 g), so no larger measures.
export const MEASUREMENT_UNITS: readonly MeasurementUnit[] = ['UNIT', 'G', 'ML'];

// Products and quantities (in stock units) needed to produce one unit
// internally (domain 3.21). Only INTERNAL products have a recipe.
export interface Recipe {
  items: { productId: string; quantity: number }[];
}

export interface SellingInformation {
  price: number;
  // Stock units consumed per unit sold, for stock-controlled products.
  stockUnitsConsumed?: number | null;
}

export interface Product {
  id: string;
  name: string;
  description: string;
  categoryCode: string;
  allergenCodes: string[];
  isSellable: boolean;
  sellingInformation: SellingInformation | null;
  stockInformation: { stockUnits: number } | null;
  pizzaComponentTypeCode: string | null;
  productionMode?: ProductionMode | null;
  recipe?: Recipe | null;
  // Null only for predefined pizzas, which have no stock of their own.
  measurementUnit?: MeasurementUnit | null;
  // Versioned address of the picture shown in the catalogue, or null.
  imageUrl?: string | null;
  // Small version of the picture for lists (WEB08), or null.
  thumbnailUrl?: string | null;
  active: boolean;
  defaultPizzaConfiguration: { components: string[] } | null;
  componentSizeConfigurations: ComponentSizeConfiguration[];
}

// Fields accepted by POST /api/products and PATCH /api/products/:id.
export interface ProductChanges {
  name?: string;
  description?: string;
  categoryCode?: string;
  allergenCodes?: string[];
  isSellable?: boolean;
  sellingInformation?: SellingInformation | null;
  stockInformation?: { stockUnits: number } | null;
  pizzaComponentTypeCode?: string | null;
  productionMode?: ProductionMode | null;
  recipe?: Recipe | null;
  measurementUnit?: MeasurementUnit;
  // Stock consumed in each configured size, when stock control starts.
  componentSizeStockUnits?: { pizzaSizeCode: string; stockUnitsConsumed: number }[];
}

// Filters of GET /api/products (BCK05). Booleans are sent as 'true'/'false'.
export interface ProductFilters {
  name?: string;
  categoryCode?: string;
  allergenCode?: string;
  pizzaComponentTypeCode?: string;
  isSellable?: boolean;
  stockControlled?: boolean;
  isPizzaComponent?: boolean;
  isPredefinedPizza?: boolean;
  active?: boolean;
  limit?: number;
  skip?: number;
}

export interface SizeConfigurationChanges {
  price: number;
  stockUnitsConsumed: number | null;
}

interface SizeConfigurationListResponse {
  count: number;
  componentSizeConfigurations: ComponentSizeConfiguration[];
}

// Same limits as the back end (productImageUpload.middleware.js).
export const PRODUCT_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const PRODUCT_IMAGE_MAX_SIZE = 2 * 1024 * 1024;

// Same limits as the back end validators.
export const PRODUCT_PAGE_SIZE = 20;
export const PRODUCT_LOOKUP_LIMIT = 100;

// Builds the query string, leaving out empty filters.
export function toProductParams(filters: ProductFilters): HttpParams {
  let params = new HttpParams();

  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === null) {
      continue;
    }

    const text = String(value).trim();

    if (text) {
      params = params.set(key, text);
    }
  }

  return params;
}

// BCK05 (products) and BCK07 (size-dependent component configurations).
// Manager only.
@Injectable({
  providedIn: 'root'
})
export class ProductService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/products';

  search(filters: ProductFilters = {}): Observable<Product[]> {
    return this.http.get<Product[]>(this.baseUrl, {
      params: toProductParams(filters)
    });
  }

  searchAll(filters: Omit<ProductFilters, 'limit' | 'skip'> = {}): Observable<Product[]> {
    const limit = PRODUCT_LOOKUP_LIMIT;
    return this.search({ ...filters, limit }).pipe(
      expand((page, index) => page.length === limit
        ? this.search({ ...filters, limit, skip: (index + 1) * limit })
        : EMPTY),
      reduce((products, page) => products.concat(page), [] as Product[])
    );
  }

  getById(id: string): Observable<Product> {
    return this.http.get<Product>(this.url(id));
  }

  create(product: ProductChanges): Observable<Product> {
    return this.http.post<Product>(this.baseUrl, product);
  }

  update(id: string, changes: ProductChanges): Observable<Product> {
    return this.http.patch<Product>(this.url(id), changes);
  }

  activate(id: string): Observable<Product> {
    return this.http.patch<Product>(`${this.url(id)}/activate`, {});
  }

  deactivate(id: string): Observable<Product> {
    return this.http.patch<Product>(`${this.url(id)}/deactivate`, {});
  }

  // Sets or replaces the picture of a product (multipart field "image").
  uploadImage(id: string, image: File): Observable<{ productId: string; imageUrl: string; thumbnailUrl?: string }> {
    const body = new FormData();
    body.append('image', image);

    return this.http.put<{ productId: string; imageUrl: string; thumbnailUrl?: string }>(`${this.url(id)}/image`, body);
  }

  removeImage(id: string): Observable<void> {
    return this.http.delete<void>(`${this.url(id)}/image`);
  }

  sizeConfigurations(productId: string): Observable<ComponentSizeConfiguration[]> {
    return this.http
      .get<SizeConfigurationListResponse>(`${this.url(productId)}/size-configurations`)
      .pipe(map(response => response.componentSizeConfigurations));
  }

  configureSize(
    productId: string,
    pizzaSizeCode: string,
    changes: SizeConfigurationChanges
  ): Observable<ComponentSizeConfiguration> {
    return this.http.put<ComponentSizeConfiguration>(
      this.sizeUrl(productId, pizzaSizeCode),
      changes
    );
  }

  removeSize(productId: string, pizzaSizeCode: string): Observable<void> {
    return this.http.delete<void>(this.sizeUrl(productId, pizzaSizeCode));
  }

  private url(id: string): string {
    return `${this.baseUrl}/${encodeURIComponent(id)}`;
  }

  private sizeUrl(productId: string, pizzaSizeCode: string): string {
    return `${this.url(productId)}/size-configurations/${encodeURIComponent(pizzaSizeCode)}`;
  }
}
