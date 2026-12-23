import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

export interface Allergen {
  code: string;
  name: string;
  // One of the 14 EU allergens, recognised by the back end from the name
  // (English or Portuguese): shown translated. Null for any other allergen.
  euCode?: string | null;
}

interface AllergenListResponse {
  count: number;
  allergens: Allergen[];
}

// BCK04 REST API: /api/allergens (Manager only).
@Injectable({
  providedIn: 'root'
})
export class AllergenService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/allergens';

  search(name?: string): Observable<Allergen[]> {
    const term = name?.trim();
    const params = term ? new HttpParams().set('name', term) : undefined;

    return this.http
      .get<AllergenListResponse>(this.baseUrl, { params })
      .pipe(map(response => response.allergens));
  }

  // Every allergen, sorted by name: fills the selectors of other pages.
  list(): Observable<Allergen[]> {
    return this.search().pipe(map(sortByName));
  }

  create(name: string): Observable<Allergen> {
    return this.http.post<Allergen>(this.baseUrl, { name: name.trim() });
  }

  rename(id: string, name: string): Observable<Allergen> {
    return this.http.patch<Allergen>(this.url(id), { name: name.trim() });
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(this.url(id));
  }

  private url(id: string): string {
    return `${this.baseUrl}/${encodeURIComponent(id)}`;
  }
}

function sortByName(allergens: Allergen[]): Allergen[] {
  return [...allergens].sort((a, b) => a.name.localeCompare(b.name));
}
