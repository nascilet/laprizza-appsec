import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import type { Order, OrderRequest, PizzaBuilderOptions, Quote } from './ordering.models';
import { guestOrderToken } from './guest-order-access';

// WEB08: client side of the order API (BCK12, ADR-0028). Quote and
// submission are public; a signed-in customer's session cookie is sent too.
@Injectable({ providedIn: 'root' })
export class OrderApi {
  private readonly http = inject(HttpClient);

  pizzaBuilderOptions(): Observable<PizzaBuilderOptions> {
    return this.http.get<PizzaBuilderOptions>('/api/catalogue/pizza-builder');
  }

  quote(request: OrderRequest): Observable<Quote> {
    return this.http.post<Quote>('/api/orders/quote', request, { withCredentials: true });
  }

  // The same key is sent again when the same draft is retried, so the back
  // end never creates the order twice.
  submit(request: OrderRequest, idempotencyKey: string): Observable<Order> {
    return this.http.post<Order>('/api/orders', request, {
      withCredentials: true,
      headers: new HttpHeaders({ 'Idempotency-Key': idempotencyKey })
    });
  }

  get(orderId: string): Observable<Order> {
    const token = guestOrderToken(orderId);

    return this.http.get<Order>(`/api/orders/${encodeURIComponent(orderId)}`, {
      withCredentials: true,
      headers: token ? new HttpHeaders({ 'X-Order-Access-Token': token }) : undefined
    });
  }

  mine(): Observable<Order[]> {
    return this.http.get<Order[]>('/api/customers/me/orders', { withCredentials: true });
  }
}
