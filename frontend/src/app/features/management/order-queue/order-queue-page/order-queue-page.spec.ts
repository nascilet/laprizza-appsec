import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PermissionService } from '../../../../core/auth/permissions';
import { FeedbackService } from '../../../../core/feedback/feedback.service';
import type { Order } from '../../../ordering/ordering.models';
import { OrderQueueService, plansByPizza, type ActivePlan, type QueuedPizza } from '../order-queue.service';
import { groupByOrder, OrderQueuePage } from './order-queue-page';

const pizza = (overrides: Partial<QueuedPizza>): QueuedPizza => ({
  id: 'ORD-000007-01',
  orderId: 'o7',
  orderNumber: 'ORD-000007',
  lineNo: 1,
  unitIndex: 1,
  markerCode: 'M08',
  pizza: { kind: 'PREDEFINED', name: 'Diavola', pizzaSizeCode: 'S', sizeName: 'Small', components: [], allergenCodes: [], unitPrice: 11.4 },
  confirmedAt: '2026-12-15T20:00:00.000Z',
  status: 'PENDING',
  startedAt: null,
  completedAt: null,
  ...overrides,
});

const OPEN: QueuedPizza[] = [
  pizza({ id: 'ORD-000008-01', orderId: 'o8', orderNumber: 'ORD-000008', markerCode: null, confirmedAt: '2026-12-15T20:10:00.000Z' }),
  pizza({ id: 'ORD-000007-02', unitIndex: 2, status: 'IN_PROGRESS' }),
  pizza({}),
];

const READY = [{
  id: 'o5', orderNumber: 'ORD-000005', fulfilment: { type: 'NON_TABLE', markerCode: null },
  items: [{ lineNo: 1, quantity: 2, pizza: { name: 'Margherita', sizeName: 'Small' } }],
  confirmedAt: '2026-12-15T19:00:00.000Z', readyAt: '2026-12-15T19:20:00.000Z', status: 'READY',
}] as unknown as Order[];

const PLAN: ActivePlan = {
  id: 'plan-1', version: 2, simulation: false, activatedAt: '2026-12-15T20:01:00.000Z',
  result: {
    planOrigin: '2026-12-15T20:00:00.000Z',
    activities: [
      { workItemId: 'ORD-000007-01', activity: 'COOKING', resourceId: 'oven-1', slot: 2, startOffsetS: 120, endOffsetS: 210 },
      { workItemId: 'ORD-000007-01', activity: 'ASSEMBLY', resourceId: 'employee-1', slot: null, startOffsetS: 0, endOffsetS: 120 },
    ],
  },
};

// WEB08 (internal): the kitchen's live order queue for Staff and Managers.
describe('OrderQueuePage', () => {
  let fixture: ComponentFixture<OrderQueuePage>;
  let service: Record<'openPizzas' | 'readyOrders' | 'activePlans' | 'releaseMarker', ReturnType<typeof vi.fn>>;
  const el = () => fixture.nativeElement as HTMLElement;

  function open(roles: string[]): void {
    service = {
      openPizzas: vi.fn(() => of(OPEN)),
      readyOrders: vi.fn(() => of(READY)),
      activePlans: vi.fn(() => of([PLAN])),
      releaseMarker: vi.fn(() => of({})),
    };
    const can = (permission: string) => permission !== 'RELEASE_DELIVERY_MARKER' || roles.includes('manager');

    TestBed.configureTestingModule({
      imports: [OrderQueuePage, TranslocoTestingModule.forRoot({ langs: { en: {} }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' } })],
      providers: [
        { provide: OrderQueueService, useValue: service },
        { provide: PermissionService, useValue: { can, roles: signal(roles) } },
      ],
    });
    fixture = TestBed.createComponent(OrderQueuePage);
    fixture.detectChanges();
  }

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('lists the open orders oldest first, each pizza with its identifier and status, and the marker', () => {
    open(['manager']);

    const orders = el().querySelectorAll('[data-testid="open-order"]');
    expect(orders.length).toBe(2);
    expect(orders[0].textContent).toContain('ORD-000007');
    expect(orders[0].textContent).toContain('M08');
    expect([...orders[0].querySelectorAll('[data-testid="queued-pizza"] .pizza-id')].map(id => id.textContent?.trim()))
      .toEqual(['ORD-000007-01', 'ORD-000007-02']);
    expect(orders[0].textContent).toContain('ordering.status.IN_PREPARATION');
    expect(orders[1].textContent).toContain('ordering.status.CONFIRMED');
    expect(el().querySelector('[data-testid="stat-waiting"]')?.textContent?.trim()).toBe('2');
    expect(el().querySelector('[data-testid="stat-ready"]')?.textContent?.trim()).toBe('1');
    expect(el().querySelector('[data-testid="ready-order"]')?.textContent).toContain('2 × Margherita (Small)');
  });

  it('shows that it is the real operation and reads the queue again every 15 seconds', () => {
    open(['staff']);

    expect(el().querySelector('[data-testid="live-badge"]')).not.toBeNull();
    expect(service.openPizzas).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(15_000);
    expect(service.openPizzas).toHaveBeenCalledTimes(2);
  });

  it('shows Staff the marker release disabled, and lets the Manager release it with a reason (AA08)', () => {
    open(['staff']);
    expect((el().querySelector('[data-testid="release-marker"]') as HTMLButtonElement).disabled).toBe(true);

    TestBed.resetTestingModule();
    open(['manager']);
    const success = vi.spyOn(TestBed.inject(FeedbackService), 'success');
    const order = fixture.componentInstance.open();
    const first = order.state === 'ready' ? order.value[0] : null;

    (el().querySelector('[data-testid="release-marker"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    fixture.componentInstance.confirmRelease(first!);
    expect(service.releaseMarker).not.toHaveBeenCalled();

    fixture.componentInstance.releaseReason.setValue('Client left without the pizzas');
    (el().querySelector('.release-form button[type="submit"]') as HTMLButtonElement).click();

    expect(service.releaseMarker).toHaveBeenCalledWith('M08', 'Client left without the pizzas');
    expect(success).toHaveBeenCalled();
  });

  it('groups the pizzas by order, in order-line order', () => {
    const orders = groupByOrder(OPEN);
    expect(orders.map(order => order.orderNumber)).toEqual(['ORD-000007', 'ORD-000008']);
    expect(orders[0].pizzas.map(p => p.unitIndex)).toEqual([1, 2]);
  });

  it('opens the Active plan and the history of a pizza, and says when a pizza is not planned yet', () => {
    open(['staff']);

    const pizzas = el().querySelectorAll<HTMLButtonElement>('[data-testid="pizza-details"]');
    pizzas[0].click();
    fixture.detectChanges();

    const detail = el().querySelector('[data-testid="pizza-detail"]') as HTMLElement;
    const steps = [...detail.querySelectorAll('[data-testid="plan-step"]')].map(step => step.textContent?.replace(/\s+/g, ' ').trim());
    expect(steps[0]).toContain('management.orderQueue.activity.ASSEMBLY');
    expect(steps[0]).toContain('employee-1');
    expect(steps[1]).toContain('oven-1');
    expect(detail.textContent).toContain('management.orderQueue.history');

    pizzas[1].click();
    fixture.detectChanges();
    expect(el().querySelectorAll('[data-testid="pizza-detail"]').length).toBe(1);
    expect(el().querySelector('[data-testid="no-plan"]')).not.toBeNull();
  });

  it('gives each pizza its plan with absolute times, in the order of the activities', () => {
    const plan = plansByPizza([PLAN]).get('ORD-000007-01')!;

    expect(plan.version).toBe(2);
    expect(plan.activities.map(step => step.activity)).toEqual(['ASSEMBLY', 'COOKING']);
    expect(plan.activities[1]).toEqual({
      activity: 'COOKING', resourceId: 'oven-1', slot: 2,
      start: '2026-12-15T20:02:00.000Z', end: '2026-12-15T20:03:30.000Z',
    });
  });
});
