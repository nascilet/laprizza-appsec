import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import type { KitchenPlanSource, PlanSummary } from '../application/load-kitchen-schedule';
import type { PizzaComponentView, SchedulePizza } from '../domain/kitchen-schedule';
import type { PlanDocument } from '../domain/plan-contract.validator';
import type { KitchenConfigurationRecord } from '../models/kitchen-config.model';

// A pizza of the preparation queue (BCK12), as the REST API returns it.
interface QueueItem {
  id: string;
  orderNumber?: string | null;
  acceptanceSequence?: number | null;
  confirmedAt?: string | null;
  pizza: {
    kind?: string;
    name?: string;
    pizzaSizeCode?: string;
    sizeName?: string;
    doughUnits?: number;
    components?: Array<{ productId: string; name?: string; pizzaComponentTypeCode: string }>;
  };
}

export function toSchedulePizza(item: QueueItem): SchedulePizza {
  const components: PizzaComponentView[] = (item.pizza.components ?? []).map(component => ({
    id: component.productId,
    name: component.name ?? component.productId,
    typeCode: component.pizzaComponentTypeCode,
  }));

  return {
    workItemId: item.id,
    orderNumber: item.orderNumber ?? null,
    kind: item.pizza.kind === 'PERSONALIZED' ? 'SPECIAL' : 'REGULAR',
    name: item.pizza.name ?? '',
    sizeCode: item.pizza.pizzaSizeCode ?? '',
    sizeName: item.pizza.sizeName ?? item.pizza.pizzaSizeCode ?? '',
    doughUnits: Number(item.pizza.doughUnits),
    components,
    arrivedAt: item.confirmedAt ?? null,
    acceptanceSequence: item.acceptanceSequence ?? null,
  };
}

/**
 * VIS08: the AI plans, the pizzas they refer to and the kitchen resources
 * they were made with, read from the existing REST APIs (BCK12-BCK14). The
 * viewer only reads: it never changes a plan or an order.
 */
@Injectable({ providedIn: 'root' })
export class KitchenPlanService implements KitchenPlanSource {
  private readonly http = inject(HttpClient);

  activePlans(): Observable<Array<PlanDocument & PlanSummary>> {
    return this.http.get<Array<PlanDocument & PlanSummary>>('/api/preparation-plans/active');
  }

  plan(planId: string): Observable<PlanDocument & PlanSummary> {
    return this.http.get<PlanDocument & PlanSummary>(`/api/preparation-plans/${encodeURIComponent(planId)}`);
  }

  // Manager only (MANAGE_PREPARATION_PLANS): the plans that can be chosen.
  planSummaries(): Observable<PlanSummary[]> {
    return this.http.get<PlanSummary[]>('/api/preparation-plans', { params: { limit: 30 } });
  }

  kitchenResources(code: string, revision: number): Observable<unknown> {
    return this.http
      .get<KitchenConfigurationRecord>(
        `/api/kitchen-configurations/${encodeURIComponent(code)}/revisions/${encodeURIComponent(String(revision))}`)
      .pipe(map(record => record.content?.operationalResources ?? null));
  }

  openPizzas(): Observable<SchedulePizza[]> {
    return this.http
      .get<{ items: QueueItem[] }>('/api/preparation-queue/items', { params: { groups: 'open' } })
      .pipe(map(response => (response.items ?? []).map(toSchedulePizza)));
  }
}
