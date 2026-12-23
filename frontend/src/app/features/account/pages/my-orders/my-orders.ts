import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';

import { Icon } from '../../../../shared/ui/icon/icon';
import { LoadingIndicator } from '../../../../shared/ui/loading-indicator/loading-indicator';
import { OrderApi } from '../../../ordering/order-api.service';
import type { Order } from '../../../ordering/ordering.models';

type View = { state: 'loading' } | { state: 'ready'; orders: Order[] } | { state: 'error' };

// WEB08: the orders of the signed-in customer's account (BCK12), newest
// first, each opening its acknowledgement.
@Component({
  selector: 'app-my-orders',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoPipe, Icon, RouterLink, DatePipe, LoadingIndicator],
  templateUrl: './my-orders.html',
  styleUrl: './my-orders.scss',
})
export class MyOrders {
  private readonly api = inject(OrderApi);

  readonly view = signal<View>({ state: 'loading' });

  constructor() {
    this.load();
  }

  load(): void {
    this.view.set({ state: 'loading' });
    this.api.mine().subscribe({
      next: orders => this.view.set({
        state: 'ready',
        orders: [...orders].sort((a, b) => b.confirmedAt.localeCompare(a.confirmedAt))
      }),
      error: () => this.view.set({ state: 'error' })
    });
  }
}
