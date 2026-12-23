import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

export interface PizzaSize {
  code: string;
  name: string;
}

interface PizzaSizeListResponse {
  count: number;
  pizzaSizes: PizzaSize[];
}

// Same limit as the back end (PizzaSize.NAME_MAX_LENGTH).
export const PIZZA_SIZE_NAME_MAX_LENGTH = 50;

// BCK06 REST API: /api/pizza-sizes (Manager only).
@Injectable({
  providedIn: 'root'
})
export class PizzaSizeService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/pizza-sizes';

  search(name?: string): Observable<PizzaSize[]> {
    const term = name?.trim();
    const params = term ? new HttpParams().set('name', term) : undefined;

    return this.http
      .get<PizzaSizeListResponse>(this.baseUrl, { params })
      .pipe(map(response => response.pizzaSizes));
  }

  create(name: string): Observable<PizzaSize> {
    return this.http.post<PizzaSize>(this.baseUrl, { name: name.trim() });
  }

  rename(id: string, name: string): Observable<PizzaSize> {
    return this.http.patch<PizzaSize>(
      `${this.baseUrl}/${encodeURIComponent(id)}`,
      { name: name.trim() }
    );
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(
      `${this.baseUrl}/${encodeURIComponent(id)}`
    );
  }
}
