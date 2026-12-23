import { describe, expect, it } from 'vitest';

import { INGREDIENT_PHOTOS } from './ingredient-photos';
import { layerOf, piecesFor, placePieces, separatePieces, visualOf } from './ingredient-visuals';

// WEB08: how the pizza studio draws catalogue components.
describe('ingredient visuals', () => {
  it('gives each seeded component type its layer', () => {
    expect(layerOf('BASE_DOUGH')).toBe('dough');
    expect(layerOf('BASE_SAUCE')).toBe('sauce');
    expect(layerOf('CHEESE')).toBe('cheese');
    expect(layerOf('TOPPING')).toBe('topping');
    expect(layerOf('SOMETHING_NEW')).toBe('topping');
  });

  it('recognises ingredients by name, in English and Portuguese', () => {
    expect(visualOf({ id: 'a', name: 'Pepperoni', typeCode: 'TOPPING' }).shape).toBe('round');
    expect(visualOf({ id: 'b', name: 'Red Onion', typeCode: 'TOPPING' }).shape).toBe('ring');
    expect(visualOf({ id: 'c', name: 'Cogumelos', typeCode: 'TOPPING' }).shape).toBe('mushroom');
    expect(visualOf({ id: 'd', name: 'Basil Pesto', typeCode: 'BASE_SAUCE' }).color)
      .not.toBe(visualOf({ id: 'e', name: 'Tomato Sauce', typeCode: 'BASE_SAUCE' }).color);
  });

  it('draws an unknown ingredient the same way every time', () => {
    const unknown = { id: 'product-42', name: 'Truffle Shavings', typeCode: 'TOPPING' };

    expect(visualOf(unknown)).toEqual(visualOf(unknown));
  });

  it('places the pieces of a topping deterministically, inside the pizza', () => {
    const first = placePieces('ham', piecesFor('chunk'), 120);
    const again = placePieces('ham', piecesFor('chunk'), 120);
    const other = placePieces('olives', piecesFor('chunk'), 120);

    expect(first).toEqual(again);
    expect(first).not.toEqual(other);
    expect(first).toHaveLength(10);
    first.forEach(piece => expect(Math.hypot(piece.x, piece.y)).toBeLessThanOrEqual(120));
  });

  it('uses the photo of an ingredient once it exists, with the size and number of its pieces', () => {
    const pepperoni = visualOf({ id: 'a', name: 'Pepperoni', typeCode: 'TOPPING' });

    expect(INGREDIENT_PHOTOS.has('topping-pepperoni')).toBe(true);
    expect(pepperoni.photo).toBe('topping-pepperoni');
    expect(pepperoni.size).toBe(58);
    expect(pepperoni.count).toBe(12);
    expect(visualOf({ id: 'b', name: 'Traditional Dough', typeCode: 'BASE_DOUGH' }).photo).toBe('dough-traditional');
    expect(visualOf({ id: 'c', name: 'Molho de tomate', typeCode: 'BASE_SAUCE' }).photo).toBe('sauce-tomato');
  });

  it('keeps drawing an ingredient without a photo', () => {
    expect(visualOf({ id: 'a', name: 'BBQ Sauce', typeCode: 'BASE_SAUCE' }).photo).toBeNull();
    expect(visualOf({ id: 'b', name: 'Green Olives', typeCode: 'TOPPING' }).photo).toBeNull();
    expect(visualOf({ id: 'c', name: 'Truffle Shavings', typeCode: 'TOPPING' }).photo).toBeNull();
  });

  it('moves toppings apart so they no longer lie on one another, inside the pizza', () => {
    const spread = () => [
      ...placePieces('prawns', 12, 120).map(piece => ({ x: piece.x, y: piece.y, radius: 20 })),
      ...placePieces('mussels', 9, 120).map(piece => ({ x: piece.x, y: piece.y, radius: 17 })),
      ...placePieces('squid', 10, 120).map(piece => ({ x: piece.x, y: piece.y, radius: 15 }))
    ];
    const pieces = spread();

    separatePieces(pieces, 130, 200);

    for (let i = 0; i < pieces.length; i += 1) {
      expect(Math.hypot(pieces[i].x, pieces[i].y)).toBeLessThanOrEqual(130 - pieces[i].radius + 0.001);
      for (let j = i + 1; j < pieces.length; j += 1) {
        const gap = Math.hypot(pieces[i].x - pieces[j].x, pieces[i].y - pieces[j].y);
        expect(gap).toBeGreaterThan((pieces[i].radius + pieces[j].radius) * 0.95);
      }
    }

    const again = spread();
    separatePieces(again, 130, 200);
    expect(again).toEqual(pieces);
  });
});
