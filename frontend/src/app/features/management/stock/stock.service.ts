import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { toProductParams } from '../products/product.service';

export interface StockEntry {
  productId: string;
  productName: string;
  categoryCode: string;
  pizzaComponentTypeCode: string | null;
  active: boolean;
  stockUnits: number;
  measurementUnit?: string | null;
}

// Answer of the increase and decrease operations.
export interface StockLevel {
  productId: string;
  productName: string;
  stockUnits: number;
}

export interface StockFilters {
  name?: string;
  categoryCode?: string;
  active?: boolean;
  limit?: number;
  skip?: number;
}

// BCK08 REST API: /api/stock (Manager only).
// Only stock-controlled products are listed.
@Injectable({
  providedIn: 'root'
})
export class StockService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/stock';

  search(filters: StockFilters = {}): Observable<StockEntry[]> {
    return this.http.get<StockEntry[]>(this.baseUrl, {
      params: toProductParams(filters)
    });
  }

  increase(productId: string, quantity: number): Observable<StockLevel> {
    return this.http.patch<StockLevel>(
      `${this.url(productId)}/increase`,
      { quantity }
    );
  }

  decrease(productId: string, quantity: number): Observable<StockLevel> {
    return this.http.patch<StockLevel>(
      `${this.url(productId)}/decrease`,
      { quantity }
    );
  }

  private url(productId: string): string {
    return `${this.baseUrl}/${encodeURIComponent(productId)}`;
  }
}
