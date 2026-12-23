import { catchError, defer, exhaustMap, map, Observable, of, take, timer } from 'rxjs';

import { deduplicatePendingPizzas } from '../domain/pending-pizzas';
import type { PendingPizza, PendingPizzaFeedState } from '../models/pending-pizza.model';
import type { PendingPizzaSource } from './kitchen-visualization.ports';

export interface PendingPizzaFeedOptions {
  pollIntervalMs: number;
  staleAfterMs: number;
}

export const DEFAULT_PENDING_PIZZA_FEED_OPTIONS: PendingPizzaFeedOptions = {
  pollIntervalMs: 5000,
  staleAfterMs: 15000,
};

type ReadResult = { ok: true; pizzas: PendingPizza[] } | { ok: false };

export class PendingPizzaFeed {
  constructor(
    private readonly source: PendingPizzaSource,
    private readonly options: PendingPizzaFeedOptions = DEFAULT_PENDING_PIZZA_FEED_OPTIONS,
    private readonly now: () => number = Date.now,
  ) {}

  watch(): Observable<PendingPizzaFeedState> {
    return defer(() => {
      let pizzas: PendingPizza[] = [];
      let lastUpdatedAt: number | null = null;

      return timer(0, this.options.pollIntervalMs).pipe(
        // A new read only starts after the previous one has finished.
        exhaustMap(() => this.read()),
        map((result): PendingPizzaFeedState => {
          if (result.ok) {
            pizzas = deduplicatePendingPizzas(result.pizzas);
            lastUpdatedAt = this.now();
            return { status: 'live', pizzas, lastUpdatedAt };
          }

          if (lastUpdatedAt === null) {
            return { status: 'unavailable', pizzas: [], lastUpdatedAt };
          }

          if (this.now() - lastUpdatedAt >= this.options.staleAfterMs) {
            return { status: 'stale', pizzas: [], lastUpdatedAt };
          }

          return { status: 'live', pizzas, lastUpdatedAt };
        }),
      );
    });
  }

  private read(): Observable<ReadResult> {
    return this.source.loadPending().pipe(
      take(1),
      map((pizzas): ReadResult => ({ ok: true, pizzas })),
      catchError(() => of<ReadResult>({ ok: false })),
    );
  }
}
