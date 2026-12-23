import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NEVER, Observable, of, throwError } from 'rxjs';

import type { PendingPizza, PendingPizzaFeedState } from '../models/pending-pizza.model';
import { PendingPizzaFeed } from './pending-pizza-feed';

const OPTIONS = { pollIntervalMs: 5000, staleAfterMs: 15000 };

function pizza(workItemId: string, acceptanceSequence = 1): PendingPizza {
  return { workItemId, orderNumber: 'ORD-000001', name: 'Margherita', sizeName: 'Medium', acceptanceSequence };
}

describe('PendingPizzaFeed', () => {
  let states: PendingPizzaFeedState[];

  beforeEach(() => {
    vi.useFakeTimers();
    states = [];
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function watch(loadPending: () => Observable<PendingPizza[]>) {
    const source = { loadPending: vi.fn(loadPending) };
    const feed = new PendingPizzaFeed(source, OPTIONS, () => Date.now());
    const subscription = feed.watch().subscribe(state => states.push(state));
    return { source, subscription };
  }

  it('reads the queue at once and then at every interval', () => {
    const { source, subscription } = watch(() => of([pizza('ORD-000001-01')]));

    vi.advanceTimersByTime(0);
    expect(source.loadPending).toHaveBeenCalledTimes(1);
    expect(states.at(-1)).toMatchObject({ status: 'live', pizzas: [pizza('ORD-000001-01')] });

    vi.advanceTimersByTime(10000);
    expect(source.loadPending).toHaveBeenCalledTimes(3);

    subscription.unsubscribe();
  });

  it('does not create a second pizza for the same work item after reconnecting', () => {
    let online = true;
    const { subscription } = watch(() => online
      ? of([pizza('ORD-000001-01'), pizza('ORD-000001-01')])
      : throwError(() => new Error('offline')));

    vi.advanceTimersByTime(0);
    online = false;
    vi.advanceTimersByTime(5000);
    online = true;
    vi.advanceTimersByTime(5000);

    expect(states.at(-1)?.status).toBe('live');
    expect(states.at(-1)?.pizzas).toEqual([pizza('ORD-000001-01')]);
    subscription.unsubscribe();
  });

  it('removes a pizza that is no longer pending', () => {
    let pending = [pizza('ORD-000001-01', 1), pizza('ORD-000002-01', 2)];
    const { subscription } = watch(() => of(pending));

    vi.advanceTimersByTime(0);
    pending = [pizza('ORD-000002-01', 2)];
    vi.advanceTimersByTime(5000);

    expect(states.at(-1)?.pizzas.map(item => item.workItemId)).toEqual(['ORD-000002-01']);
    subscription.unsubscribe();
  });

  it('reports the queue as unavailable when it was never received', () => {
    const { subscription } = watch(() => throwError(() => new Error('offline')));

    vi.advanceTimersByTime(0);

    expect(states.at(-1)).toEqual({ status: 'unavailable', pizzas: [], lastUpdatedAt: null });
    subscription.unsubscribe();
  });

  it('hides old pizzas once the data is stale and shows them again after reconnecting', () => {
    let online = true;
    const { subscription } = watch(() => online ? of([pizza('ORD-000001-01')]) : throwError(() => new Error('offline')));

    vi.advanceTimersByTime(0);
    const lastUpdatedAt = states.at(-1)?.lastUpdatedAt;
    online = false;

    vi.advanceTimersByTime(10000);
    expect(states.at(-1)?.status).toBe('live');

    vi.advanceTimersByTime(5000);
    expect(states.at(-1)).toEqual({ status: 'stale', pizzas: [], lastUpdatedAt });

    online = true;
    vi.advanceTimersByTime(5000);
    expect(states.at(-1)).toMatchObject({ status: 'live', pizzas: [pizza('ORD-000001-01')] });
    subscription.unsubscribe();
  });

  it('does not start a new read while the previous one is still running', () => {
    const { source, subscription } = watch(() => NEVER);

    vi.advanceTimersByTime(30000);

    expect(source.loadPending).toHaveBeenCalledTimes(1);
    subscription.unsubscribe();
  });

  it('stops reading the queue after unsubscribing', () => {
    const { source, subscription } = watch(() => of([]));

    vi.advanceTimersByTime(0);
    subscription.unsubscribe();
    vi.advanceTimersByTime(60000);

    expect(source.loadPending).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
