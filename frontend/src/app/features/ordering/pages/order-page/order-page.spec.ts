import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';

import { CatalogueService } from '../../../management/catalogue/catalogue.service';
import { OrderApi } from '../../order-api.service';
import { BUILDER, GARLIC_BREAD, MARGHERITA, transloco } from '../../testing';
import { OrderPage } from './order-page';

const PIZZA = { ...MARGHERITA, category: { code: 'pizzas', name: 'Pizzas' } };

// WEB08: "Order now": products by category, ordering from the cards, and the
// pizza studio opened in a dialog over the page.
describe('OrderPage', () => {
  let fixture: ComponentFixture<OrderPage>;

  const el = () => fixture.nativeElement as HTMLElement;
  const page = () => fixture.componentInstance;

  function create(products = of([PIZZA, GARLIC_BREAD])): void {
    sessionStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [OrderPage, transloco],
      providers: [
        provideRouter([]),
        { provide: CatalogueService, useValue: { search: () => products } },
        { provide: OrderApi, useValue: { pizzaBuilderOptions: () => of(BUILDER) } }
      ]
    });
    fixture = TestBed.createComponent(OrderPage);
    fixture.detectChanges();
  }

  beforeEach(() => create());

  it('lists only the pizzas, which are the only products ordered online', () => {
    const tabs = [...el().querySelectorAll('[role="tab"]')].map(tab => tab.textContent?.trim());
    expect(tabs).toEqual(['catalogue.categories.Pizzas']);
    expect(el().querySelector('[data-product="Margherita"] [data-testid="card-order"]')).not.toBeNull();
    expect(el().querySelector('[data-product="Garlic Bread"]')).toBeNull();
  });

  it('uses pizza cards through their buttons only', () => {
    expect(el().querySelector('[data-product="Margherita"] .card-link')).toBeNull();
  });

  it('opens the details of a pizza to order it, without offering to customize it again', () => {
    (el().querySelector('[data-product="Margherita"] [data-testid="card-order"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(el().querySelector('[data-testid="detail-order"]')).not.toBeNull();
    expect(el().querySelector('[data-testid="detail-customize"]')).toBeNull();
  });

  it('opens the empty studio in a dialog over the page, and closes it', () => {
    (el().querySelector('[data-testid="open-studio"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(page().studio()).toEqual({ pizza: null });
    expect(el().querySelector('dialog.studio-dialog app-order-builder')).not.toBeNull();

    (el().querySelector('[data-testid="close-studio"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(page().studio()).toBeNull();
    expect(el().querySelector('app-order-builder')).toBeNull();
  });

  it('opens the studio with the pizza to customize, from its card', () => {
    (el().querySelector('[data-product="Margherita"] [data-testid="card-customize"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(page().studio()).toEqual({ pizza: PIZZA });
  });

  it('opens the details of a product from its card', () => {
    (el().querySelector('[data-product="Margherita"] [data-testid="card-order"]') as HTMLButtonElement).click();

    expect(page().detail()).toBe(PIZZA);
  });

  it('closes the studio and confirms a pizza added from it', () => {
    page().openStudio(null);
    page().onAdded('Margherita');
    fixture.detectChanges();

    expect(page().studio()).toBeNull();
    expect(el().querySelector('[data-testid="studio-added"]')?.textContent).toContain('ordering.builder.added');
  });

  it('filters the pizzas as the client types, showing every match together without the categories', () => {
    const search = el().querySelector('[data-testid="pizza-search"]') as HTMLInputElement;
    search.value = 'marg';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(page().results().map(entry => entry.name)).toEqual(['Margherita']);
    expect(el().querySelector('.category-bar')).toBeNull();
    expect(el().querySelector('[data-product="Margherita"]')).not.toBeNull();

    // Other products are not ordered online, so never found here.
    page().query.set('garlic');
    fixture.detectChanges();
    expect(page().results()).toEqual([]);
    expect(el().querySelector('.state[role="status"]')?.textContent).toContain('catalogue.noResults');

    page().clearSearch();
    fixture.detectChanges();
    expect(el().querySelector('.category-bar')).not.toBeNull();
  });

  it('shows an error when the products cannot be loaded', () => {
    create(throwError(() => new Error('down')));

    expect(el().querySelector('[role="alert"]')).not.toBeNull();
  });
});
