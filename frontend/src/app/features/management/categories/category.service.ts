import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

export interface ProductCategory {
  code: string;
  name: string;
  description?: string;
  // Only categories marked this way can classify predefined pizzas (domain rule 4.5).
  forPredefinedPizzas?: boolean;
}

export interface CategoryInput {
  name: string;
  description: string;
  forPredefinedPizzas: boolean;
}

interface CategoryListResponse {
  count: number;
  categories: ProductCategory[];
}

// BCK03 REST API: /api/product-categories (Manager only).
@Injectable({
  providedIn: 'root'
})
export class CategoryService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/product-categories';

  search(name?: string): Observable<ProductCategory[]> {
    const term = name?.trim();
    const params = term ? new HttpParams().set('name', term) : undefined;

    return this.http
      .get<CategoryListResponse>(this.baseUrl, { params })
      .pipe(map(response => response.categories));
  }

  // Every category, sorted by name: fills the selectors of other pages.
  list(): Observable<ProductCategory[]> {
    return this.search().pipe(map(sortByName));
  }

  // Categories that may classify predefined pizzas (domain rule 4.5).
  listForPredefinedPizzas(): Observable<ProductCategory[]> {
    return this.list().pipe(
      map(categories => categories.filter(category => category.forPredefinedPizzas))
    );
  }

  create(input: CategoryInput): Observable<ProductCategory> {
    return this.http.post<ProductCategory>(this.baseUrl, this.clean(input));
  }

  update(id: string, input: CategoryInput): Observable<ProductCategory> {
    return this.http.patch<ProductCategory>(this.url(id), this.clean(input));
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(this.url(id));
  }

  private clean(input: CategoryInput): CategoryInput {
    return {
      name: input.name.trim(),
      description: input.description.trim(),
      forPredefinedPizzas: input.forPredefinedPizzas
    };
  }

  private url(id: string): string {
    return `${this.baseUrl}/${encodeURIComponent(id)}`;
  }
}

function sortByName(categories: ProductCategory[]): ProductCategory[] {
  return [...categories].sort((a, b) => a.name.localeCompare(b.name));
}
