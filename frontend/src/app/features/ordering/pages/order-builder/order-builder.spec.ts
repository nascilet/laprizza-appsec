import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';

import { OrderApi } from '../../order-api.service';
import { OrderDraftStore } from '../../order-draft.store';
import type { PizzaBuilderOptions } from '../../ordering.models';
import { BUILDER, MARGHERITA, transloco } from '../../testing';
import { OrderBuilder } from './order-builder';

// WEB08: the client builds predefined and personalized pizzas in the pizza
// studio, opened by the order page from scratch or with a menu pizza.
describe('OrderBuilder', () => {
  let fixture: ComponentFixture<OrderBuilder>;
  let draft: OrderDraftStore;

  const el = () => fixture.nativeElement as HTMLElement;
  const builder = () => fixture.componentInstance;
  const [DOUGH, TOPPINGS] = BUILDER.componentTypes;

  function create(options = of(BUILDER)): void {
    sessionStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [OrderBuilder, transloco],
      providers: [
        provideRouter([]),
        { provide: OrderApi, useValue: { pizzaBuilderOptions: () => options } }
      ]
    });
    fixture = TestBed.createComponent(OrderBuilder);
    draft = TestBed.inject(OrderDraftStore);
    fixture.detectChanges();
  }

  beforeEach(() => create());

  // Size, then dough: the mandatory steps of the test catalogue.
  function chooseBase(): void {
    builder().chooseCustomSize('MEDIUM');
    builder().toggle(DOUGH, 'dough');
  }

  it('starts with an empty board and nothing chosen', () => {
    expect(builder().customSelection()).toEqual({});
    expect(builder().customReady()).toBe(false);
    expect(builder().steps().map(step => (step.kind === 'size' ? 'SIZE' : step.type.code))).toEqual(['SIZE', 'BASE_DOUGH', 'TOPPING']);
  });

  it('shows every step with its choices at once, and says what is still to choose', () => {
    fixture.detectChanges();

    expect(el().querySelectorAll('.group').length).toBe(3);
    expect(el().querySelectorAll('[data-size]').length).toBe(2);
    expect(el().querySelector('.options[data-type="TOPPING"] [data-component="ham"]')).not.toBeNull();
    expect(builder().missingSteps()).toEqual(['ordering.size', 'Dough', 'Toppings']);

    builder().chooseCustomSize('MEDIUM');
    builder().toggle(DOUGH, 'dough');
    builder().toggle(TOPPINGS, 'ham');
    expect(builder().missingSteps()).toEqual([]);
    expect(builder().customReady()).toBe(true);
  });

  it('opens a step only once the mandatory steps before it are chosen', () => {
    fixture.detectChanges();
    expect(builder().isLocked(1)).toBe(true);
    expect(builder().lockedBy(2)).toEqual(['ordering.size', 'Dough']);
    expect((el().querySelector('.options[data-type="TOPPING"]') as HTMLFieldSetElement).disabled).toBe(true);

    // Toppings cannot be put on the bare board.
    builder().toggle(TOPPINGS, 'ham');
    builder().chooseNone(TOPPINGS);
    expect(builder().selectedIn('TOPPING')).toEqual([]);
    expect(builder().isDecided('TOPPING')).toBe(false);

    builder().chooseCustomSize('MEDIUM');
    expect(builder().isLocked(1)).toBe(false);
    expect(builder().isLocked(2)).toBe(true);

    builder().toggle(DOUGH, 'dough');
    fixture.detectChanges();
    expect(builder().isLocked(2)).toBe(false);
    expect((el().querySelector('.options[data-type="TOPPING"]') as HTMLFieldSetElement).disabled).toBe(false);
  });

  it('draws nothing on the board while there is no dough', () => {
    chooseBase();
    builder().toggle(TOPPINGS, 'ham');
    expect(builder().canvasComponents().map(component => component.id)).toEqual(['dough', 'ham']);

    // A size without the chosen dough drops it: the toppings leave the board.
    builder().customSelection.update(selection => ({ ...selection, BASE_DOUGH: [] }));
    expect(builder().canvasComponents()).toEqual([]);
  });

  it('needs an explicit choice on optional steps too: a component or none', () => {
    chooseBase();
    expect(builder().customReady()).toBe(false);

    builder().chooseNone(TOPPINGS);
    expect(builder().isNone(TOPPINGS)).toBe(true);
    expect(builder().customReady()).toBe(true);

    builder().addCustom();
    expect(draft.toRequest().items).toEqual([
      { kind: 'PERSONALIZED', components: ['dough'], pizzaSizeCode: 'MEDIUM', quantity: 1 }
    ]);
  });

  it('offers no "none" choice for a mandatory step', () => {
    builder().chooseNone(DOUGH);

    expect(builder().isDecided('BASE_DOUGH')).toBe(false);
  });

  it('adds a personalized pizza with the chosen components and starts again', () => {
    chooseBase();
    builder().toggle(TOPPINGS, 'ham');

    expect(builder().customReady()).toBe(true);
    expect(builder().customPrice()).toBe(3.5);

    builder().addCustom();

    expect(draft.toRequest().items).toEqual([
      { kind: 'PERSONALIZED', components: ['dough', 'ham'], pizzaSizeCode: 'MEDIUM', quantity: 1 }
    ]);
    expect(builder().customSelection()).toEqual({});
  });

  it('reopens a step when its last choice is removed', () => {
    chooseBase();
    builder().toggle(TOPPINGS, 'ham');
    builder().toggle(TOPPINGS, 'ham');

    expect(builder().isDecided('TOPPING')).toBe(false);
    expect(builder().customReady()).toBe(false);
  });

  it('blocks further choices once a type has its maximum', () => {
    chooseBase();
    builder().toggle(TOPPINGS, 'ham');
    builder().toggle(TOPPINGS, 'olives');

    expect(builder().isBlocked(TOPPINGS, 'corn')).toBe(true);
    builder().toggle(TOPPINGS, 'corn');
    expect(builder().selectedIn('TOPPING')).toEqual(['ham', 'olives']);
  });

  it('accepts any number of components when a type has no maximum', () => {
    const unbounded: PizzaBuilderOptions = {
      ...BUILDER,
      componentTypes: [DOUGH, { ...TOPPINGS, maxComponents: null }]
    };
    create(of(unbounded));
    const toppings = unbounded.componentTypes[1];
    chooseBase();

    ['ham', 'olives', 'corn'].forEach(id => builder().toggle(toppings, id));

    expect(builder().selectedIn('TOPPING')).toEqual(['ham', 'olives', 'corn']);
    expect(builder().isBlocked(toppings, 'corn')).toBe(false);
    expect(builder().customProblems()).toEqual([]);
    expect(builder().customReady()).toBe(true);
  });

  it('drops the components not offered in a new size and asks for that choice again', () => {
    chooseBase();
    builder().toggle(TOPPINGS, 'ham');

    builder().chooseCustomSize('LARGE');

    expect(builder().selectedIn('BASE_DOUGH')).toEqual(['dough']);
    expect(builder().selectedIn('TOPPING')).toEqual([]);
    expect(builder().isDecided('TOPPING')).toBe(false);
  });

  it('opens a menu pizza complete in the size of its "from" price and adds it unchanged as the menu pizza', () => {
    let added = '';
    builder().added.subscribe(name => (added = name));
    fixture.componentRef.setInput('pizza', MARGHERITA);
    fixture.detectChanges();

    expect(builder().origin()).toBe(MARGHERITA);
    expect(builder().customSize()).toBe('MEDIUM');
    expect(builder().selectedIn('BASE_DOUGH')).toEqual(['dough']);
    expect(builder().steps().every(step => builder().isStepDone(step))).toBe(true);
    expect(builder().isUnchanged()).toBe(true);
    expect(builder().customName()).toBe('Margherita');
    expect(builder().customPrice()).toBe(9);

    builder().chooseCustomSize('LARGE');
    builder().changeCustomQuantity(2);
    builder().addCustom();

    expect(draft.toRequest().items).toEqual([{ kind: 'PREDEFINED', productId: 'pizza-1', pizzaSizeCode: 'LARGE', quantity: 3 }]);
    expect(draft.lines()[0].label).toMatchObject({ name: 'Margherita', sizeName: 'Large', estimatedUnitPrice: 12 });
    expect(added).toBe('Margherita');
    expect(builder().origin()).toBeNull();
  });

  it('opens a menu pizza in its cheapest size, whatever the order of the sizes', () => {
    fixture.componentRef.setInput('pizza', {
      ...MARGHERITA,
      availableSizes: [{ code: 'MEDIUM', name: 'Medium', price: 9 }, { code: 'LARGE', name: 'Large', price: 7 }]
    });
    fixture.detectChanges();

    expect(builder().customSize()).toBe('LARGE');
  });

  it('shows the sizes by name only, and a summary with the toppings listed', () => {
    fixture.componentRef.setInput('pizza', MARGHERITA);
    fixture.detectChanges();
    builder().toggle(TOPPINGS, 'ham');
    fixture.detectChanges();

    const size = el().querySelector('[data-size="MEDIUM"]') as HTMLElement;
    expect(size.textContent?.trim()).toContain('Medium');
    expect(size.textContent).not.toContain('€');
    expect([...el().querySelectorAll('.summary .row.list li')].map(item => item.textContent?.trim())).toEqual(['Ham']);
  });

  it('offers to start over only for a pizza built from scratch', () => {
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="clear-pizza"]')).not.toBeNull();

    fixture.componentRef.setInput('pizza', MARGHERITA);
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="clear-pizza"]')).toBeNull();
  });

  it('emits closed from its close button', () => {
    let closed = false;
    builder().closed.subscribe(() => (closed = true));

    (el().querySelector('[data-testid="close-studio"]') as HTMLButtonElement).click();

    expect(closed).toBe(true);
  });

  it('adds a changed menu pizza as a personalized pizza that keeps its origin', () => {
    builder().customize(MARGHERITA);
    builder().toggle(TOPPINGS, 'ham');

    expect(builder().isUnchanged()).toBe(false);

    builder().addCustom();

    expect(draft.toRequest().items).toEqual([{
      kind: 'PERSONALIZED',
      sourceProductId: 'pizza-1',
      components: ['dough', 'ham'],
      pizzaSizeCode: 'MEDIUM',
      quantity: 1
    }]);
  });

  it('draws each chosen topping on the pizza', () => {
    chooseBase();
    builder().toggle(TOPPINGS, 'ham');
    fixture.detectChanges();

    expect(el().querySelector('.studio app-pizza-canvas g[data-topping="ham"]')).not.toBeNull();
    expect(el().querySelector('.studio app-pizza-canvas g[data-topping="olives"]')).toBeNull();
  });

  it('shows an error with a retry when the ingredients cannot be loaded', () => {
    create(throwError(() => new Error('down')));

    expect(el().querySelector('[role="alert"]')).not.toBeNull();
  });
});
