import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';

import { OrderApi } from './order-api.service';
import type { Order, OrderStatus } from './ordering.models';

// WEB08: the order the client has just placed, with or without an account,
// stays one click away in the header ("My order") while it is open:
// confirmed, in preparation, and ready until the client says it was received
// (it may still be on the counter, or on its way to the table). A ready order
// is let go by itself some hours later, in case the client never says so.

// What is kept between pages of this browser session (like a guest's order
// token, see guest-order-access.ts): enough to show the link and read the
// order again.
export interface ActiveOrder {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  readyAt: string | null;
}

const KEY = 'laprizza.activeOrder';

// How long a ready order stays in the header when the client never confirms
// that it was received.
export const READY_ORDER_KEPT_MS = 2 * 60 * 60 * 1000;

function read(): ActiveOrder | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as ActiveOrder) : null;
  } catch {
    return null;
  }
}

function write(order: ActiveOrder | null): void {
  try {
    if (order) {
      sessionStorage.setItem(KEY, JSON.stringify(order));
    } else {
      sessionStorage.removeItem(KEY);
    }
  } catch {
    // Without storage the link lasts until the page is reloaded.
  }
}

const summary = (order: Order): ActiveOrder => ({
  id: order.id,
  orderNumber: order.orderNumber,
  status: order.status,
  readyAt: order.readyAt,
});

@Injectable({ providedIn: 'root' })
export class ActiveOrderStore {
  private readonly api = inject(OrderApi);

  // The open order, if any.
  readonly order = signal<ActiveOrder | null>(this.initial());

  // The full order as last read, for the order page to follow its status.
  readonly latest = signal<Order | null>(null);

  // A new order replaces the previous one in the header.
  track(order: Order): void {
    this.latest.set(order);
    this.set(summary(order));
  }

  // Reads the open order again, to follow its status. An order that can no
  // longer be read (gone, or not this client's) leaves the header.
  refresh(): void {
    const current = this.order();

    if (!current) {
      return;
    }

    this.api.get(current.id).subscribe({
      next: order => {
        if (this.order()?.id !== order.id) {
          return;
        }

        this.latest.set(order);
        this.set(this.expired(summary(order)) ? null : summary(order));
      },
      error: (error: unknown) => {
        if (error instanceof HttpErrorResponse && [401, 403, 404].includes(error.status)) {
          this.clear();
        }
        // Other failures (offline, server down): try again next time.
      },
    });
  }

  // True while the order still needs to be followed (not yet ready).
  inProgress(): boolean {
    const status = this.order()?.status;
    return status === 'CONFIRMED' || status === 'IN_PREPARATION';
  }

  // The client received the order: it leaves the header.
  clear(): void {
    this.latest.set(null);
    this.set(null);
  }

  private set(order: ActiveOrder | null): void {
    this.order.set(order);
    write(order);
  }

  private initial(): ActiveOrder | null {
    const stored = read();

    if (stored && this.expired(stored)) {
      write(null);
      return null;
    }

    return stored;
  }

  private expired(order: ActiveOrder, now = Date.now()): boolean {
    return order.status === 'READY'
      && order.readyAt !== null
      && now - new Date(order.readyAt).getTime() > READY_ORDER_KEPT_MS;
  }
}
