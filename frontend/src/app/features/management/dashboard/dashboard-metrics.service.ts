import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { EMPTY, expand, map, Observable, reduce } from 'rxjs';

import type { Order } from '../../ordering/ordering.models';
import { InvitationManagementService } from '../invitations/invitation-management.service';
import { PizzaComponentType, PizzaComponentTypeService } from '../pizza-component-types/pizza-component-type.service';
import { StockService, type StockEntry } from '../stock/stock.service';
import { UserManagementService } from '../users/user-management.service';
import { CHART_DAYS, firstChartDay } from './dashboard-charts';

// Largest page of the orders listing (BCK12).
const ORDERS_LIMIT = 500;

// Largest page of the stock listing (BCK08).
const STOCK_PAGE = 100;

/**
 * Figures for the management dashboard, read from the APIs the management
 * pages already use: nothing is computed or stored for the dashboard alone.
 * Each figure is read only for the roles that may see it (AA08).
 */
@Injectable({ providedIn: 'root' })
export class DashboardMetricsService {
  private readonly http = inject(HttpClient);
  private readonly stock = inject(StockService);
  private readonly users = inject(UserManagementService);
  private readonly invitations = inject(InvitationManagementService);
  private readonly componentTypes = inject(PizzaComponentTypeService);

  // Pizzas waiting or being prepared in the queue (BCK12, Manager and Staff).
  pizzasToPrepare(): Observable<number> {
    return this.http
      .get<{ items: unknown[] }>('/api/preparation-queue/items', { params: { status: 'PENDING,IN_PROGRESS', limit: 1000 } })
      .pipe(map(response => response.items.length));
  }

  // Orders of the last days of the charts, today included (BCK12, Manager
  // and Staff). The listing returns at most 500 orders, far above what the
  // restaurant takes in a month.
  recentOrders(now = new Date(), days = CHART_DAYS): Observable<Order[]> {
    return this.http.get<Order[]>('/api/orders', {
      params: { from: firstChartDay(now, days).toISOString(), limit: ORDERS_LIMIT },
    });
  }

  // Every active stock-controlled product (BCK08, Manager), read page by page.
  stockLevels(): Observable<StockEntry[]> {
    const page = (skip: number) => this.stock.search({ active: true, limit: STOCK_PAGE, skip }).pipe(map(entries => ({ skip, entries })));

    return page(0).pipe(
      expand(({ skip, entries }) => (entries.length === STOCK_PAGE ? page(skip + STOCK_PAGE) : EMPTY)),
      reduce((all, { entries }) => [...all, ...entries], [] as StockEntry[])
    );
  }

  // The pizza component types, to group the ingredients (BCK07, Manager).
  componentTypeList(): Observable<PizzaComponentType[]> {
    return this.componentTypes.list();
  }

  // User accounts (Administrator).
  userCount(): Observable<number> {
    return this.users.getUsers().pipe(map(response => response.count));
  }

  // Activation invitations not yet used, revoked or expired (Administrator).
  pendingInvitations(): Observable<number> {
    return this.invitations
      .getInvitations()
      .pipe(map(response => response.data.filter(invitation => invitation.status === 'pending').length));
  }
}
