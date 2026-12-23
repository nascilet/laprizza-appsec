import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { map, Observable, shareReplay } from 'rxjs';

import {
  ManagementRoleService,
  type ManagementRole,
} from '../../../../core/auth/management-role.service';
import {
  managementPage,
  managementPagePath,
  type ManagementPage,
} from '../../../../core/auth/management-pages';
import { Icon, type IconName } from '../../../../shared/ui/icon/icon';
import type { Order } from '../../../ordering/ordering.models';
import type { PizzaComponentType } from '../../pizza-component-types/pizza-component-type.service';
import type { StockEntry } from '../../stock/stock.service';
import {
  lowestStock,
  topIngredients,
  type IngredientGroup,
  niceMax,
  ordersByDay,
  ordersOfToday,
  revenueOf,
  topPizzas,
  type DayBar,
  type RankBar,
} from '../dashboard-charts';
import { DashboardMetricsService } from '../dashboard-metrics.service';

type MetricId = 'ordersToday' | 'pizzasToPrepare' | 'revenue' | 'users' | 'pendingInvitations';
type ChartId = 'ordersByDay' | 'topPizzas' | 'topIngredients' | 'lowestStock';

// A figure of the dashboard and the page where it is dealt with.
// A figure with no page of its own (the revenue) names its icon.
interface MetricDefinition {
  id: MetricId;
  page?: ManagementPage;
  icon?: IconName;
  money?: boolean;
}

type Loadable<T> = { state: 'loading' } | { state: 'ready'; value: T } | { state: 'error' };

// The figures and charts each role follows; the menu on the left already
// lists every page, so the dashboard repeats none of it.
const METRICS: Record<ManagementRole, MetricDefinition[]> = {
  manager: [
    { id: 'ordersToday', page: 'orders' },
    { id: 'pizzasToPrepare', page: 'orders' },
    { id: 'revenue', icon: 'chart', money: true },
  ],
  staff: [
    { id: 'ordersToday', page: 'orders' },
    { id: 'pizzasToPrepare', page: 'orders' },
  ],
  administrator: [
    { id: 'users', page: 'users' },
    { id: 'pendingInvitations', page: 'invitations' },
  ],
};

const CHARTS: Record<ManagementRole, ChartId[]> = {
  manager: ['ordersByDay', 'topPizzas', 'topIngredients', 'lowestStock'],
  staff: ['ordersByDay', 'topPizzas'],
  administrator: [],
};

// Grid lines of the orders chart: the top, the middle and the baseline.
const GRID_STEPS = [1, 0.5, 0];

/**
 * The management start page: the figures of the day and charts of the last
 * month (orders per day, best-selling pizzas and ingredients, products
 * running out), each
 * figure leading to the page where it is handled. The orders and the stock
 * are read once and shared by the figures and charts built on them.
 */
@Component({
  selector: 'app-management-dashboard',
  standalone: true,
  imports: [RouterLink, TranslocoPipe, Icon, DatePipe, CurrencyPipe],
  templateUrl: './dashboard-page.html',
  styleUrl: './dashboard-page.scss',
})
export class ManagementDashboard {
  private readonly roleService = inject(ManagementRoleService);
  private readonly metricsService = inject(DashboardMetricsService);

  readonly role = computed<ManagementRole>(() => this.roleService.activeRole() ?? 'staff');

  readonly values = signal<Partial<Record<MetricId, Loadable<number>>>>({});
  readonly orders = signal<Loadable<Order[]>>({ state: 'loading' });
  readonly stock = signal<Loadable<StockEntry[]>>({ state: 'loading' });
  readonly componentTypes = signal<Loadable<PizzaComponentType[]>>({ state: 'loading' });

  // Requests shared by the figures and the charts of one reading.
  private orders$: Observable<Order[]> | null = null;
  private stock$: Observable<StockEntry[]> | null = null;

  readonly gridSteps = GRID_STEPS;

  readonly metrics = computed(() =>
    METRICS[this.role()].map(metric => ({
      ...metric,
      icon: metric.icon ?? (metric.page ? managementPage(metric.page).icon : 'chart'),
      path: metric.page ? managementPagePath(metric.page) : null,
    }))
  );

  readonly charts = computed(() => new Set(CHARTS[this.role()]));

  readonly days = computed<DayBar[]>(() => {
    const orders = this.orders();
    return orders.state === 'ready' ? ordersByDay(orders.value, new Date()) : [];
  });

  readonly daysMax = computed(() => niceMax(Math.max(0, ...this.days().map(day => day.orders))));

  readonly pizzas = computed<RankBar[]>(() => {
    const orders = this.orders();
    return orders.state === 'ready' ? topPizzas(orders.value) : [];
  });

  readonly pizzasMax = computed(() => Math.max(1, ...this.pizzas().map(bar => bar.value)));

  // The orders and the component types are both needed for the ingredients.
  readonly ingredientsState = computed<'loading' | 'error' | 'ready'>(() => {
    const orders = this.orders().state;
    const types = this.componentTypes().state;

    if (orders === 'error' || types === 'error') {
      return 'error';
    }

    return orders === 'ready' && types === 'ready' ? 'ready' : 'loading';
  });

  readonly ingredients = computed<IngredientGroup[]>(() => {
    const orders = this.orders();
    const types = this.componentTypes();
    return orders.state === 'ready' && types.state === 'ready' ? topIngredients(orders.value, types.value) : [];
  });

  // Longest bar of the ingredients, for a common scale across the groups.
  readonly ingredientsMax = computed(() =>
    Math.max(1, ...this.ingredients().flatMap(group => group.bars.map(bar => bar.value)))
  );

  readonly lowStock = computed<RankBar[]>(() => {
    const stock = this.stock();
    return stock.state === 'ready' ? lowestStock(stock.value) : [];
  });

  readonly lowStockMax = computed(() => Math.max(1, ...this.lowStock().map(bar => bar.value)));

  constructor() {
    // The figures and charts of the active role, read again when it changes.
    effect(() => {
      const role = this.role();
      untracked(() => this.loadAll(role));
    });
  }

  valueOf(id: MetricId): Loadable<number> {
    return this.values()[id] ?? { state: 'loading' };
  }

  // Height of a bar, in % of the chart.
  barHeight(value: number, max: number): number {
    return (value / max) * 100;
  }

  // Reads a figure again (after an error), with what it is built on.
  load(id: MetricId): void {
    if (id === 'ordersToday' || id === 'revenue') {
      this.orders$ = null;
      this.loadOrders();
    }

    this.loadMetric(id);
  }

  reloadOrders(): void {
    this.orders$ = null;
    this.loadOrders();
    METRICS[this.role()].filter(m => m.id === 'ordersToday' || m.id === 'revenue').forEach(m => this.loadMetric(m.id));
  }

  reloadStock(): void {
    this.stock$ = null;
    this.loadStock();
  }

  reloadIngredients(): void {
    if (this.orders().state === 'error') {
      this.reloadOrders();
    }

    this.loadComponentTypes();
  }

  private loadAll(role: ManagementRole): void {
    this.orders$ = null;
    this.stock$ = null;

    const charts = CHARTS[role];

    if (charts.includes('ordersByDay') || charts.includes('topPizzas')) {
      this.loadOrders();
    }

    if (charts.includes('lowestStock')) {
      this.loadStock();
    }

    if (charts.includes('topIngredients')) {
      this.loadComponentTypes();
    }

    METRICS[role].forEach(metric => this.loadMetric(metric.id));
  }

  private loadOrders(): void {
    this.orders.set({ state: 'loading' });
    this.recentOrders().subscribe({
      next: value => this.orders.set({ state: 'ready', value }),
      error: () => this.orders.set({ state: 'error' }),
    });
  }

  private loadStock(): void {
    this.stock.set({ state: 'loading' });
    this.stockLevels().subscribe({
      next: value => this.stock.set({ state: 'ready', value }),
      error: () => this.stock.set({ state: 'error' }),
    });
  }

  private loadComponentTypes(): void {
    this.componentTypes.set({ state: 'loading' });
    this.metricsService.componentTypeList().subscribe({
      next: value => this.componentTypes.set({ state: 'ready', value }),
      error: () => this.componentTypes.set({ state: 'error' }),
    });
  }

  private loadMetric(id: MetricId): void {
    this.values.update(values => ({ ...values, [id]: { state: 'loading' } }));

    this.source(id).subscribe({
      next: value => this.values.update(values => ({ ...values, [id]: { state: 'ready', value } })),
      error: () => this.values.update(values => ({ ...values, [id]: { state: 'error' } })),
    });
  }

  private recentOrders(): Observable<Order[]> {
    return (this.orders$ ??= this.metricsService.recentOrders().pipe(shareReplay(1)));
  }

  private stockLevels(): Observable<StockEntry[]> {
    return (this.stock$ ??= this.metricsService.stockLevels().pipe(shareReplay(1)));
  }

  private source(id: MetricId): Observable<number> {
    switch (id) {
      case 'ordersToday':
        return this.recentOrders().pipe(map(orders => ordersOfToday(orders, new Date())));
      case 'revenue':
        return this.recentOrders().pipe(map(revenueOf));
      case 'pizzasToPrepare':
        return this.metricsService.pizzasToPrepare();
      case 'users':
        return this.metricsService.userCount();
      case 'pendingInvitations':
        return this.metricsService.pendingInvitations();
    }
  }
}
