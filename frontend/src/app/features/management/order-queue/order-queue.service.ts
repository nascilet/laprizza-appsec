import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import type { Order, OrderedPizza, PizzaWorkItemSummary } from '../../ordering/ordering.models';

// A pizza of the preparation queue (BCK12): one per unit ordered, with the
// order it belongs to and its delivery marker.
export interface QueuedPizza {
  id: string;
  orderId: string;
  orderNumber: string;
  lineNo: number;
  unitIndex: number;
  markerCode: string | null;
  pizza: OrderedPizza;
  confirmedAt: string;
  status: PizzaWorkItemSummary['status'];
  startedAt: string | null;
  completedAt: string | null;
}

// An Active preparation plan (BCK14), as far as the queue needs it.
export interface ActivePlan {
  id: string;
  version: number;
  simulation: boolean;
  activatedAt: string | null;
  result: {
    planOrigin: string | null;
    activities: {
      workItemId: string;
      activity: 'ASSEMBLY' | 'COOKING';
      resourceId: string;
      slot: number | null;
      startOffsetS: number;
      endOffsetS: number;
    }[];
  };
}

// What the plan says about one pizza: who assembles it, which oven and slot
// cook it, and when (absolute times).
export interface PizzaPlan {
  planId: string;
  version: number;
  simulation: boolean;
  activatedAt: string | null;
  activities: {
    activity: 'ASSEMBLY' | 'COOKING';
    resourceId: string;
    slot: number | null;
    start: string | null;
    end: string | null;
  }[];
}

// The plan of each pizza, by pizza identifier (the plan's work item).
export function plansByPizza(plans: ActivePlan[]): Map<string, PizzaPlan> {
  const byPizza = new Map<string, PizzaPlan>();

  for (const plan of plans) {
    const origin = plan.result.planOrigin ? new Date(plan.result.planOrigin).getTime() : Number.NaN;
    const at = (offsetS: number) => (Number.isNaN(origin) ? null : new Date(origin + offsetS * 1000).toISOString());

    for (const activity of plan.result.activities) {
      const entry = byPizza.get(activity.workItemId) ?? {
        planId: plan.id,
        version: plan.version,
        simulation: plan.simulation,
        activatedAt: plan.activatedAt,
        activities: [],
      };

      entry.activities.push({
        activity: activity.activity,
        resourceId: activity.resourceId,
        slot: activity.slot,
        start: at(activity.startOffsetS),
        end: at(activity.endOffsetS),
      });
      byPizza.set(activity.workItemId, entry);
    }
  }

  for (const entry of byPizza.values()) {
    entry.activities.sort((a, b) => (a.start ?? '').localeCompare(b.start ?? ''));
  }

  return byPizza;
}

/**
 * WEB08 (internal): the orders and pizzas the kitchen works on, read from
 * the BCK12 API (Manager and Staff), and the Manager's release of a marker
 * held by an order that will not complete.
 */
@Injectable({ providedIn: 'root' })
export class OrderQueueService {
  private readonly http = inject(HttpClient);

  // Every pizza of the orders not yet ready, including the ones already
  // done, so each open order is complete.
  openPizzas(): Observable<QueuedPizza[]> {
    return this.http
      .get<{ items: QueuedPizza[] }>('/api/preparation-queue/items', { params: { groups: 'open' } })
      .pipe(map(response => response.items));
  }

  // The orders that became ready since `since`.
  readyOrders(since: Date): Observable<Order[]> {
    return this.http.get<Order[]>('/api/orders', {
      params: { status: 'READY', from: since.toISOString(), limit: 200 },
    });
  }

  // The Active preparation plans (BCK14, Manager and Staff).
  activePlans(): Observable<ActivePlan[]> {
    return this.http.get<ActivePlan[]>('/api/preparation-plans/active');
  }

  releaseMarker(markerCode: string, reason: string): Observable<unknown> {
    return this.http.post(`/api/delivery-markers/${encodeURIComponent(markerCode)}/release`, { reason });
  }
}
