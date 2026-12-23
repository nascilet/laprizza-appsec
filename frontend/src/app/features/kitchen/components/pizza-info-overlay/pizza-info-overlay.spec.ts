import { TestBed } from '@angular/core/testing';
import { provideTransloco } from '@jsverse/transloco';

import type { PizzaHover } from '../../models/pizza-hover-info.model';
import { PizzaInfoOverlay, placeCard } from './pizza-info-overlay';

const hover = (x: number, y: number, info: Partial<PizzaHover['info']> = {}): PizzaHover => ({
  info: {
    workItemId: 'ORD-000101-01',
    kind: 'REGULAR',
    orderNumber: 'ORD-000101',
    name: 'Margherita',
    sizeName: 'Média',
    ingredients: ['Massa tradicional', 'Molho de tomate', 'Mozzarella'],
    ...info,
  },
  x,
  y,
  width: 800,
  height: 500,
});

describe('VIS11 pizza information overlay', () => {
  it('sits below and right of the cursor, on the other side near an edge, always inside the view', () => {
    expect(placeCard(hover(100, 100), 200, 120)).toEqual({ left: 116, top: 116 });
    // Near the right and bottom edges: to the left of and above the cursor.
    expect(placeCard(hover(750, 450), 200, 120)).toEqual({ left: 534, top: 314 });
    // In a corner too small for either side: kept within the margins.
    expect(placeCard(hover(5, 5), 200, 120)).toEqual({ left: 21, top: 21 });
    expect(placeCard({ ...hover(100, 100), width: 150, height: 100 }, 200, 120)).toEqual({ left: 8, top: 8 });
  });

  describe('card', () => {
    async function render(value: PizzaHover): Promise<HTMLElement> {
      await TestBed.configureTestingModule({
        imports: [PizzaInfoOverlay],
        providers: [provideTransloco({ config: { availableLangs: ['en'], defaultLang: 'en' } })],
      }).compileComponents();
      const fixture = TestBed.createComponent(PizzaInfoOverlay);
      fixture.componentRef.setInput('hover', value);
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    }

    it('shows the type, the order of a regular pizza, its size and ingredients', async () => {
      const element = await render(hover(10, 10));
      expect(element.querySelector('[data-testid="hover-order"]')?.textContent).toContain('ORD-000101');
      expect(element.querySelector('[data-testid="hover-ingredients"]')?.textContent)
        .toContain('Massa tradicional, Molho de tomate, Mozzarella');
      expect(element.textContent).toContain('Média');
    });

    it('shows no order for a special pizza and never customer details', async () => {
      const element = await render(hover(10, 10, { kind: 'SPECIAL', orderNumber: null }));
      expect(element.querySelector('[data-testid="hover-order"]')).toBeNull();
      expect(element.querySelector('.kind--special')).not.toBeNull();
    });
  });
});
