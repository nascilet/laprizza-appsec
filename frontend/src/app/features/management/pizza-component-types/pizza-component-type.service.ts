import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

export interface PizzaComponentType {
  code: string;
  name: string;
  assemblyOrder: number;
  minComponents?: number;
  maxComponents?: number | null;
}

export interface PizzaComponentTypeInput {
  name: string;
  assemblyOrder: number;
  minComponents: number;
  // Null means unbounded.
  maxComponents: number | null;
}

// BCK07 REST API: /api/pizza-component-types (Manager only).
@Injectable({
  providedIn: 'root'
})
export class PizzaComponentTypeService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/pizza-component-types';

  search(name?: string): Observable<PizzaComponentType[]> {
    const term = name?.trim();
    const params = term ? new HttpParams().set('name', term) : undefined;

    return this.http.get<PizzaComponentType[]>(this.baseUrl, { params });
  }

  // Every component type in assembly order: fills the selectors of other pages.
  list(): Observable<PizzaComponentType[]> {
    return this.search().pipe(
      map(types => [...types].sort((a, b) => a.assemblyOrder - b.assemblyOrder))
    );
  }

  create(input: PizzaComponentTypeInput): Observable<PizzaComponentType> {
    return this.http.post<PizzaComponentType>(this.baseUrl, { ...input, name: input.name.trim() });
  }

  update(id: string, input: PizzaComponentTypeInput): Observable<PizzaComponentType> {
    return this.http.put<PizzaComponentType>(this.url(id), { ...input, name: input.name.trim() });
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(this.url(id));
  }

  private url(id: string): string {
    return `${this.baseUrl}/${encodeURIComponent(id)}`;
  }
}
