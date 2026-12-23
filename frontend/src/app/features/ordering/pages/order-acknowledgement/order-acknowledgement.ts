import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';

import { LoadingIndicator } from '../../../../shared/ui/loading-indicator/loading-indicator';
import { ActiveOrderStore } from '../../active-order.store';
import { OrderApi } from '../../order-api.service';
import type { Order, PizzaWorkItemSummary } from '../../ordering.models';

type View = { state: 'loading' } | { state: 'ready'; order: Order } | { state: 'notFound' } | { state: 'error' };

/**
 * WEB08: acknowledgement of a submitted order. The client's submission is the
 * confirmation (BCK12): the page shows the recorded status and submission
 * time, the order number, the delivery marker, the pizzas and the total.
 * Right after submitting, the order comes from the submission response;
 * otherwise it is read again (a guest needs this browser session's token).
 * While it is the client's open order ("My order" in the header) its status
 * follows the kitchen, and once ready the client says when it was received.
 */
@Component({
  selector: 'app-order-acknowledgement',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslocoPipe, DatePipe, LoadingIndicator],
  templateUrl: './order-acknowledgement.html',
  styleUrl: './order-acknowledgement.scss'
})
export class OrderAcknowledgement implements OnInit {
  private readonly api = inject(OrderApi);
  private readonly router = inject(Router);
  private readonly activeOrder = inject(ActiveOrderStore);

  private readonly orderId = inject(ActivatedRoute).snapshot.paramMap.get('orderId') ?? '';

  readonly view = signal<View>({ state: 'loading' });

  // The order shown: its latest reading when it is the open order.
  readonly shownOrder = computed<Order | null>(() => {
    const view = this.view();

    if (view.state !== 'ready') {
      return null;
    }

    const latest = this.activeOrder.latest();
    return latest?.id === view.order.id ? latest : view.order;
  });

  // The order is the one in the header (not yet received).
  readonly isOpenOrder = computed(() => this.activeOrder.order()?.id === this.orderId);

  ngOnInit(): void {
    const fromSubmission = (this.router.currentNavigation()?.extras.state?.['order']
      ?? globalThis.history?.state?.order) as Order | undefined;

    if (fromSubmission?.id === this.orderId) {
      this.view.set({ state: 'ready', order: fromSubmission });
      return;
    }

    this.load();
  }

  load(): void {
    this.view.set({ state: 'loading' });
    this.api.get(this.orderId).subscribe({
      next: order => {
        this.view.set({ state: 'ready', order });

        // A fresh reading of the open order also updates the header.
        if (this.activeOrder.order()?.id === order.id) {
          this.activeOrder.track(order);
        }
      },
      error: (error: unknown) => this.view.set({
        state: error instanceof HttpErrorResponse && error.status === 404 ? 'notFound' : 'error'
      })
    });
  }

  // The kitchen status of the pizzas of a line, grouped (a line of two
  // pizzas may have one ready and one still being prepared).
  lineStatus(order: Order, lineNo: number): { status: PizzaWorkItemSummary['status']; count: number }[] {
    const counts = new Map<PizzaWorkItemSummary['status'], number>();

    for (const pizza of order.pizzas ?? []) {
      if (pizza.lineNo === lineNo) {
        counts.set(pizza.status, (counts.get(pizza.status) ?? 0) + 1);
      }
    }

    return [...counts].map(([status, count]) => ({ status, count }));
  }

  // The client has the order: it leaves the header.
  received(): void {
    this.activeOrder.clear();
    void this.router.navigateByUrl('/');
  }
}
