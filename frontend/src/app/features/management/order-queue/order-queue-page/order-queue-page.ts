import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';
import { timer } from 'rxjs';

import { PermissionService } from '../../../../core/auth/permissions';
import { describeApiError } from '../../../../core/feedback/api-error';
import { FeedbackService } from '../../../../core/feedback/feedback.service';
import { notBlank } from '../../../../shared/forms/validators';
import { Icon } from '../../../../shared/ui/icon/icon';
import { LoadingIndicator } from '../../../../shared/ui/loading-indicator/loading-indicator';
import type { Order } from '../../../ordering/ordering.models';
import { OrderQueueService, plansByPizza, type PizzaPlan, type QueuedPizza } from '../order-queue.service';

type Loadable<T> = { state: 'loading' } | { state: 'ready'; value: T } | { state: 'error'; messageKey: string };

// An order not yet ready, with every one of its pizzas.
export interface OpenOrder {
  orderId: string;
  orderNumber: string;
  markerCode: string | null;
  confirmedAt: string;
  status: 'CONFIRMED' | 'IN_PREPARATION';
  pizzas: QueuedPizza[];
}

// The queue is live: it is read again every 15 seconds.
export const QUEUE_REFRESH_MS = 15_000;

// Groups the pizzas by order, oldest order first, pizzas in order-line order.
export function groupByOrder(pizzas: QueuedPizza[]): OpenOrder[] {
  const orders = new Map<string, OpenOrder>();

  for (const pizza of pizzas) {
    const order = orders.get(pizza.orderId) ?? {
      orderId: pizza.orderId,
      orderNumber: pizza.orderNumber,
      markerCode: pizza.markerCode,
      confirmedAt: pizza.confirmedAt,
      status: 'CONFIRMED' as const,
      pizzas: [],
    };

    order.pizzas.push(pizza);
    orders.set(pizza.orderId, order);
  }

  return [...orders.values()]
    .map(order => ({
      ...order,
      // Started as soon as one of its pizzas is being prepared or done.
      status: order.pizzas.some(pizza => pizza.status !== 'PENDING') ? 'IN_PREPARATION' as const : 'CONFIRMED' as const,
      pizzas: [...order.pizzas].sort((a, b) => a.lineNo - b.lineNo || a.unitIndex - b.unitIndex),
    }))
    .sort((a, b) => a.confirmedAt.localeCompare(b.confirmedAt));
}

/**
 * WEB08 (internal): the order queue of the kitchen for Staff and Managers.
 * Each open order shows its delivery marker and every pizza with its own
 * identifier and status; a pizza opens its Active plan (BCK14: who assembles
 * it, which oven and slot, when) and its history (submitted, started,
 * completed). Customer contacts and dietary profiles are never shown. The
 * orders ready today follow. It is the real,
 * operational queue (not a simulation or replay), read again every few
 * seconds. Actions a role may not take stay visible but disabled (AA08):
 * releasing a marker is for the Manager.
 */
@Component({
  selector: 'app-order-queue-page',
  standalone: true,
  imports: [DatePipe, ReactiveFormsModule, TranslocoPipe, Icon, LoadingIndicator],
  templateUrl: './order-queue-page.html',
  styleUrl: './order-queue-page.scss',
})
export class OrderQueuePage {
  private readonly service = inject(OrderQueueService);
  private readonly feedback = inject(FeedbackService);
  private readonly permissions = inject(PermissionService);

  readonly open = signal<Loadable<OpenOrder[]>>({ state: 'loading' });
  readonly ready = signal<Loadable<Order[]>>({ state: 'loading' });
  // The Active plans, by pizza (BCK14).
  readonly plans = signal<Loadable<Map<string, PizzaPlan>>>({ state: 'loading' });

  // The pizza whose plan and history are open.
  readonly selectedPizza = signal<string | null>(null);

  readonly canRelease = computed(() => this.permissions.can('RELEASE_DELIVERY_MARKER'));

  // The order whose marker is being released (a reason is asked for).
  readonly releasingId = signal<string | null>(null);
  readonly releaseSending = signal(false);
  readonly releaseReason = new FormControl('', { nonNullable: true, validators: [Validators.required, notBlank, Validators.maxLength(300)] });

  readonly waiting = computed(() => this.countPizzas('PENDING'));
  readonly inProgress = computed(() => this.countPizzas('IN_PROGRESS'));
  readonly readyToday = computed(() => {
    const ready = this.ready();
    return ready.state === 'ready' ? ready.value.length : null;
  });

  constructor() {
    this.load();

    timer(QUEUE_REFRESH_MS, QUEUE_REFRESH_MS)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
  }

  load(): void {
    this.service.openPizzas().subscribe({
      next: pizzas => this.open.set({ state: 'ready', value: groupByOrder(pizzas) }),
      error: error => this.open.set({ state: 'error', messageKey: describeApiError(error).messageKey }),
    });

    this.service.activePlans().subscribe({
      next: plans => this.plans.set({ state: 'ready', value: plansByPizza(plans) }),
      error: error => this.plans.set({ state: 'error', messageKey: describeApiError(error).messageKey }),
    });

    const now = new Date();
    this.service.readyOrders(new Date(now.getFullYear(), now.getMonth(), now.getDate())).subscribe({
      next: orders => this.ready.set({
        state: 'ready',
        value: [...orders].sort((a, b) => (b.readyAt ?? '').localeCompare(a.readyAt ?? '')),
      }),
      error: error => this.ready.set({ state: 'error', messageKey: describeApiError(error).messageKey }),
    });
  }

  togglePizza(pizza: QueuedPizza): void {
    this.selectedPizza.update(current => (current === pizza.id ? null : pizza.id));
  }

  planOf(pizza: QueuedPizza): PizzaPlan | null {
    const plans = this.plans();
    return plans.state === 'ready' ? plans.value.get(pizza.id) ?? null : null;
  }

  startRelease(order: OpenOrder): void {
    if (!this.canRelease()) {
      return;
    }

    this.releaseReason.reset();
    this.releasingId.set(order.orderId);
  }

  cancelRelease(): void {
    this.releasingId.set(null);
  }

  confirmRelease(order: OpenOrder): void {
    if (!order.markerCode || this.releaseSending()) {
      return;
    }

    if (this.releaseReason.invalid) {
      this.releaseReason.markAsTouched();
      return;
    }

    this.releaseSending.set(true);

    this.service.releaseMarker(order.markerCode, this.releaseReason.value.trim()).subscribe({
      next: () => {
        this.releaseSending.set(false);
        this.releasingId.set(null);
        this.feedback.success('management.orderQueue.released', { marker: order.markerCode, order: order.orderNumber });
        this.load();
      },
      error: error => {
        this.releaseSending.set(false);
        this.feedback.error(describeApiError(error).messageKey);
      },
    });
  }

  // "2 × Margherita (Small), 1 × Diavola (Medium)".
  linesOf(order: Order): string {
    return order.items.map(line => `${line.quantity} × ${line.pizza.name} (${line.pizza.sizeName})`).join(', ');
  }

  private countPizzas(status: QueuedPizza['status']): number | null {
    const open = this.open();
    return open.state === 'ready'
      ? open.value.reduce((sum, order) => sum + order.pizzas.filter(pizza => pizza.status === status).length, 0)
      : null;
  }
}
