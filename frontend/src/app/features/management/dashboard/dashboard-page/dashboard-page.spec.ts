import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ManagementRoleService, type ManagementRole } from '../../../../core/auth/management-role.service';
import type { Order } from '../../../ordering/ordering.models';
import { DashboardMetricsService } from '../dashboard-metrics.service';
import { ManagementDashboard } from './dashboard-page';

// The management start page shows the figures the active role follows, each
// with a link to where it is handled, the charts of the last month, and no
// repeated shortcuts.

const today = new Date();
const DOUGH = { productId: 'd1', name: 'Traditional Dough', pizzaComponentTypeCode: 'dough' };
const MOZZARELLA = { productId: 'm1', name: 'Mozzarella', pizzaComponentTypeCode: 'cheese' };
const PEPPERONI = { productId: 'p1', name: 'Pepperoni', pizzaComponentTypeCode: 'topping' };
const COMPONENTS: Record<string, typeof DOUGH[]> = {
  Margherita: [DOUGH, MOZZARELLA],
  Diavola: [DOUGH, MOZZARELLA, PEPPERONI],
};

const order = (name: string, quantity: number, totalPrice: number, daysAgo = 0): Order => ({
  id: name + daysAgo,
  orderNumber: 'ORD',
  client: { kind: 'GUEST', customerNumber: null },
  fulfilment: { type: 'NON_TABLE', markerCode: null },
  items: [{ lineNo: 1, quantity, unitPrice: totalPrice / quantity, lineTotal: totalPrice,
    pizza: { kind: 'PREDEFINED', name, pizzaSizeCode: 'S', sizeName: 'Small', components: COMPONENTS[name] ?? [], allergenCodes: [], unitPrice: totalPrice / quantity } }],
  pizzaCount: quantity,
  totalPrice,
  allergenCodes: [],
  status: 'CONFIRMED',
  confirmedAt: new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysAgo, 12).toISOString(),
  readyAt: null,
} as Order);
const stockEntry = (productName: string, stockUnits: number) =>
  ({ productId: productName, productName, categoryCode: 'c', pizzaComponentTypeCode: null, active: true, stockUnits });
describe('ManagementDashboard', () => {
  let fixture: ComponentFixture<ManagementDashboard>;
  let role: ReturnType<typeof signal<ManagementRole | null>>;
  let metrics: Record<string, ReturnType<typeof vi.fn>>;

  const el = () => fixture.nativeElement as HTMLElement;
  const shown = () => [...el().querySelectorAll('[data-metric]')].map(item => item.getAttribute('data-metric'));
  const valueOf = (id: string) => el().querySelector(`[data-metric="${id}"] [data-testid="metric-value"]`)?.textContent?.trim();

  function create(active: ManagementRole): void {
    role = signal<ManagementRole | null>(active);
    metrics = {
      recentOrders: vi.fn(() => of([order('Margherita', 2, 19.2), order('Diavola', 1, 11.4), order('Margherita', 3, 28.8, 3)])),
      stockLevels: vi.fn(() => of([stockEntry('Basil', 0), stockEntry('Mozzarella', 12), stockEntry('Ham', 0), stockEntry('Flour', 40)])),
      pizzasToPrepare: vi.fn(() => of(5)),
      componentTypeList: vi.fn(() => of([
        { code: 'dough', name: 'Dough', assemblyOrder: 1 },
        { code: 'sauce', name: 'Sauce', assemblyOrder: 2 },
        { code: 'cheese', name: 'Cheese', assemblyOrder: 3 },
        { code: 'topping', name: 'Topping', assemblyOrder: 4 },
      ])),
      userCount: vi.fn(() => of(9)),
      pendingInvitations: vi.fn(() => of(1)),
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [
        ManagementDashboard,
        TranslocoTestingModule.forRoot({ langs: { en: {} }, translocoConfig: { availableLangs: ['en'], defaultLang: 'en' } }),
      ],
      providers: [
        provideRouter([]),
        { provide: ManagementRoleService, useValue: { activeRole: role } },
        { provide: DashboardMetricsService, useValue: metrics },
      ],
    });
    fixture = TestBed.createComponent(ManagementDashboard);
    fixture.detectChanges();
  }

  beforeEach(() => create('manager'));

  it('shows the Manager the orders and pizzas of the day and the revenue of the month', () => {
    expect(shown()).toEqual(['ordersToday', 'pizzasToPrepare', 'revenue']);
    expect(valueOf('ordersToday')).toBe('2');
    expect(valueOf('revenue')).toContain('59.40');
    expect(el().querySelector('[data-metric="ordersToday"] a')?.getAttribute('href')).toBe('/management/orders');
  });

  it('leaves the products out of stock to the lowest-stock chart', () => {
    expect(el().querySelector('[data-metric="outOfStock"]')).toBeNull();
    expect(el().querySelector('[data-chart="lowestStock"] a')?.getAttribute('href')).toBe('/management/stock');
  });

  it('shows the Manager the ingredients ordered most within each type, in assembly order', () => {
    const groups = [...el().querySelectorAll('[data-testid="ingredient-group"]')].map(group => ({
      type: group.querySelector('h3')?.textContent?.trim(),
      first: group.querySelector('.rank-label')?.textContent?.trim(),
      units: group.querySelector('.rank-value')?.textContent?.trim(),
    }));

    expect(groups).toEqual([
      { type: 'Dough', first: 'Traditional Dough', units: '6' },
      { type: 'Cheese', first: 'Mozzarella', units: '6' },
      { type: 'Topping', first: 'Pepperoni', units: '1' },
    ]);
  });

  it('no longer shows the registered customers', () => {
    expect(el().querySelector('[data-metric="customers"]')).toBeNull();
  });

  it('reads the orders and the stock once, for the figures and the charts', () => {
    expect(metrics['recentOrders']).toHaveBeenCalledTimes(1);
    expect(metrics['stockLevels']).toHaveBeenCalledTimes(1);
  });

  it('charts the orders of each of the last 30 days, the best-selling pizzas and the lowest stock', () => {
    const bars = el().querySelectorAll('[data-testid="day-bar"]');
    expect(bars.length).toBe(30);
    expect(bars[29].getAttribute('aria-label')).toMatch(/: 2$/);
    expect(bars[26].getAttribute('aria-label')).toMatch(/: 1$/);

    const pizzas = [...el().querySelectorAll('[data-testid="rank-row"]')].map(row =>
      `${row.querySelector('.rank-label')?.textContent?.trim()} ${row.querySelector('.rank-value')?.textContent?.trim()}`);
    expect(pizzas).toEqual(['Margherita 5', 'Diavola 1']);

    const stock = [...el().querySelectorAll('[data-testid="stock-row"]')];
    expect(stock.map(row => row.querySelector('.rank-label')?.textContent?.trim())).toEqual(['Basil', 'Ham', 'Mozzarella', 'Flour']);
    expect(stock[0].classList).toContain('out');
  });

  it('reads only the figures of the role (AA08)', () => {
    create('staff');

    expect(shown()).toEqual(['ordersToday', 'pizzasToPrepare']);
    expect(metrics['stockLevels']).not.toHaveBeenCalled();
    expect(metrics['componentTypeList']).not.toHaveBeenCalled();
    expect(el().querySelector('[data-chart="lowestStock"]')).toBeNull();
    expect(el().querySelector('[data-chart="topIngredients"]')).toBeNull();
    expect(el().querySelector('[data-chart="ordersByDay"]')).not.toBeNull();
    expect(metrics['userCount']).not.toHaveBeenCalled();
  });

  it('shows the Administrator the accounts and pending invitations', () => {
    create('administrator');

    expect(shown()).toEqual(['users', 'pendingInvitations']);
    expect(valueOf('pendingInvitations')).toBe('1');
    expect(metrics['recentOrders']).not.toHaveBeenCalled();
    expect(el().querySelector('.charts')).toBeNull();
  });

  it('explains a figure that cannot be read and reads it again on request', () => {
    metrics['pizzasToPrepare'].mockReturnValueOnce(throwError(() => new Error('down')));
    fixture.componentInstance.load('pizzasToPrepare');
    fixture.detectChanges();

    expect(el().querySelector('[data-metric="pizzasToPrepare"] [role="alert"]')).not.toBeNull();

    (el().querySelector('[data-metric="pizzasToPrepare"] button') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(valueOf('pizzasToPrepare')).toBe('5');
  });

  it('repeats no shortcut of the menu', () => {
    expect(el().querySelector('.quick-links, app-recent-resources')).toBeNull();
  });
});
