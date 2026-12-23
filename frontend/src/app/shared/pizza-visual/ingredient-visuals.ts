// WEB08: how each pizza component is drawn in the pizza studio.

import { hashOf, seededRandom } from '../math/numeric';
import { INGREDIENT_PHOTOS } from './ingredient-photos';

export type Layer = 'dough' | 'sauce' | 'cheese' | 'topping';

export type PieceShape =
  | 'round'      // pepperoni, salami
  | 'ring'       // olives, onion, peppers, jalapeños
  | 'mushroom'
  | 'leaf'       // basil, rocket
  | 'chunk'      // ham, bacon, prosciutto, tuna, chicken
  | 'cube'       // pineapple
  | 'kernel'     // sweetcorn
  | 'shrimp'
  | 'fish'       // anchovies
  | 'tomato'     // cherry tomatoes
  | 'nut'        // walnuts
  | 'drizzle'    // olive oil: glossy drops blended into the pizza
  | 'crumble';   // cheeses on top, anything else

// How a photographed topping is blended into the pizza: resting on it (the default), softened
// (edges and colour blended, texture kept: gorgonzola), roasted (darker, less saturated, softer:
// cherry tomatoes) or melted (soft cheese such as goat cheese).
export type Finish = 'resting' | 'softened' | 'roasted' | 'melted';

export interface IngredientVisual {
  layer: Layer;
  shape: PieceShape;
  // Main and secondary colours of the piece or the layer.
  color: string;
  accent: string;
  // Photo in /images/ingredients (without extension), or null to draw it.
  photo: string | null;
  // Pieces of a topping on the pizza, and their size in pizza units (the
  // pizza is 340 units wide, about 30 cm: roughly 11 units per centimetre).
  count: number;
  size: number;
  partial: boolean;
  finish: Finish;
  // Doughs only: how large the dough is drawn, and how much of it the sauce,
  // cheese and toppings cover (1 = the traditional dough).
  scale: number;
  inner: number;
}

export interface VisualComponent {
  id: string;
  name: string;
  typeCode: string;
}

interface Rule {
  words: string[];
  shape: PieceShape;
  color: string;
  accent: string;
  photo?: string;
  // Rings shown mostly as arcs, as they fall on a real pizza.
  partial?: boolean;
  finish?: Finish;
  scale?: number;
  inner?: number;
  count?: number;
  size?: number;
}

// Order matters: the first rule whose word appears in the name wins.
const TOPPING_RULES: Rule[] = [
  { words: ['pepperoni', 'salami', 'chouriço', 'chorizo', 'linguiça'], shape: 'round', color: '#b8322a', accent: '#7d1d18', photo: 'topping-pepperoni', count: 12, size: 58 },
  { words: ['olive oil', 'azeite'], shape: 'drizzle', color: '#e2b84a', accent: '#fff4c8', count: 14, size: 30 },
  { words: ['black olive', 'azeitona preta', 'azeitonas pretas'], shape: 'ring', color: '#2b2622', accent: '#4a423b', photo: 'topping-black-olives', finish: 'softened', count: 16, size: 22 },
  { words: ['olive', 'azeitona'], shape: 'ring', color: '#2b2622', accent: '#4a423b' },
  { words: ['red onion', 'cebola roxa'], shape: 'ring', color: '#9b4d8f', accent: '#e6c7e0', photo: 'topping-red-onion', partial: true, count: 12, size: 52 },
  { words: ['onion', 'cebola'], shape: 'ring', color: '#9b4d8f', accent: '#e6c7e0' },
  { words: ['jalape'], shape: 'ring', color: '#3f8a2e', accent: '#a5d36e', photo: 'topping-jalapenos', count: 13, size: 35 },
  { words: ['green pepper', 'pimento verde', 'pimentão verde', 'pimentos verdes'], shape: 'ring', color: '#3f9b3a', accent: '#8fd16f', photo: 'topping-green-peppers', partial: true, count: 11, size: 50 },
  { words: ['pepper', 'pimento', 'pimentão'], shape: 'ring', color: '#3f9b3a', accent: '#8fd16f' },
  { words: ['mushroom', 'funghi', 'cogumelo'], shape: 'mushroom', color: '#c9a27c', accent: '#8a6a4b', photo: 'topping-mushrooms', count: 12, size: 50 },
  { words: ['basil', 'manjericão'], shape: 'leaf', color: '#3c8d2f', accent: '#2a6420', photo: 'topping-fresh-basil', count: 4, size: 50 },
  { words: ['rocket', 'rúcula', 'arugula'], shape: 'leaf', color: '#3c8d2f', accent: '#2a6420', photo: 'topping-rocket', count: 11, size: 70 },
  { words: ['oregano', 'orégão', 'orégãos'], shape: 'leaf', color: '#4f7a2a', accent: '#35561c', photo: 'topping-dried-oregano', count: 5, size: 120 },
  { words: ['spinach', 'espinafre'], shape: 'leaf', color: '#3c8d2f', accent: '#2a6420' },
  { words: ['prosciutto', 'presunto', 'parma'], shape: 'chunk', color: '#d77f7a', accent: '#f3c9c2', photo: 'topping-prosciutto', count: 6, size: 78 },
  { words: ['ham', 'fiambre'], shape: 'chunk', color: '#ee9b9b', accent: '#f8cfcf', photo: 'topping-ham', count: 12, size: 45 },
  { words: ['bacon', 'toucinho'], shape: 'chunk', color: '#a8432f', accent: '#f0c2a8', photo: 'topping-bacon', count: 18, size: 48 },
  { words: ['chicken', 'frango'], shape: 'chunk', color: '#e0b77e', accent: '#c4904e' },
  { words: ['tuna', 'atum'], shape: 'chunk', color: '#b98b6e', accent: '#e0c1a8', photo: 'topping-tuna', count: 11, size: 45 },
  { words: ['anchov', 'anchova', 'biqueirão'], shape: 'fish', color: '#7a6a5f', accent: '#c8bdb3', photo: 'topping-anchovies', count: 8, size: 75 },
  { words: ['mussel', 'mexilh'], shape: 'round', color: '#2e2a33', accent: '#e8a25a', photo: 'topping-mussels', count: 9, size: 44 },
  { words: ['squid', 'calamar', 'lula'], shape: 'ring', color: '#f1e6d2', accent: '#d9c3a3', photo: 'topping-squid-rings', count: 10, size: 38 },
  { words: ['prawn', 'shrimp', 'camarão', 'gamba'], shape: 'shrimp', color: '#f08a5d', accent: '#fbd0b9', photo: 'topping-prawns', count: 12, size: 55 },
  { words: ['pineapple', 'ananás', 'abacaxi'], shape: 'cube', color: '#f4c84a', accent: '#e0a92a', photo: 'topping-pineapple', count: 13, size: 38 },
  { words: ['corn', 'milho'], shape: 'kernel', color: '#f7d14a', accent: '#e3ad1f', photo: 'topping-sweetcorn', count: 18, size: 32 },
  { words: ['cherry tomato', 'tomate cereja', 'tomates cereja'], shape: 'tomato', color: '#d8352a', accent: '#f07a5a', photo: 'topping-cherry-tomatoes', finish: 'roasted', count: 11, size: 35 },
  { words: ['tomato', 'tomate'], shape: 'tomato', color: '#d8352a', accent: '#f07a5a' },
  { words: ['walnut', 'noz', 'nozes', 'nut'], shape: 'nut', color: '#9a6a3f', accent: '#c99a68', photo: 'topping-walnuts', count: 10, size: 38 },
  { words: ['gorgonzola', 'blue', 'azul'], shape: 'crumble', color: '#f1ebd9', accent: '#7f95a8', photo: 'topping-gorgonzola', finish: 'softened', count: 11, size: 38 },
  { words: ['goat', 'cabra'], shape: 'crumble', color: '#fbf8f1', accent: '#e8e0cf', photo: 'topping-goat-cheese', finish: 'melted', count: 8, size: 45 },
  { words: ['parmesan', 'parmesão', 'parmigiano', 'grana padano'], shape: 'crumble', color: '#f3dd9b', accent: '#e3c46c', photo: 'topping-parmesan', count: 18, size: 26 }
];

const SAUCE_RULES: Rule[] = [
  { words: ['pesto', 'basil', 'manjericão'], shape: 'crumble', color: '#5f8f2e', accent: '#3f6b1d', photo: 'sauce-basil-pesto' },
  { words: ['white', 'cream', 'branco', 'natas', 'bechamel'], shape: 'crumble', color: '#f3ead6', accent: '#e2d3b4', photo: 'sauce-white-cream' },
  { words: ['bbq', 'barbecue'], shape: 'crumble', color: '#6b2a18', accent: '#4a1b0f' },
  { words: ['tomato', 'tomate'], shape: 'crumble', color: '#c7362a', accent: '#a52a20', photo: 'sauce-tomato' }
];
const DEFAULT_SAUCE = { color: '#c7362a', accent: '#a52a20' };

const CHEESE_RULES: Rule[] = [
  { words: ['vegan', 'vegetal'], shape: 'crumble', color: '#f6e7a8', accent: '#e7d17d', photo: 'cheese-vegan' },
  { words: ['cheddar'], shape: 'crumble', color: '#f2a03d', accent: '#d9822a' },
  { words: ['buffalo', 'búfala', 'bufala', 'burrata', 'fior di latte'], shape: 'crumble', color: '#fffdf6', accent: '#ece6d6', photo: 'cheese-buffalo-mozzarella' },
  { words: ['mozzarella'], shape: 'crumble', color: '#fbf3d6', accent: '#efdfa8', photo: 'cheese-mozzarella' }
];
const DEFAULT_CHEESE = { color: '#fbf3d6', accent: '#efdfa8' };

const DOUGH_RULES: Rule[] = [
  { words: ['wholemeal', 'whole', 'integral'], shape: 'crumble', color: '#b98552', accent: '#8f5f35', photo: 'dough-wholemeal' },
  // A thin, low rim: more room inside it, so the sauce reaches the rim as on the others.
  { words: ['gluten', 'glúten'], shape: 'crumble', color: '#ead6ad', accent: '#cdb084', photo: 'dough-gluten-free', scale: 0.97, inner: 1.05 },
  { words: ['thin', 'fina'], shape: 'crumble', color: '#e8c58f', accent: '#c99a5c' }
];
// Any other dough looks like the traditional one.
const DEFAULT_DOUGH = { color: '#e3b877', accent: '#c48a4a', photo: 'dough-traditional' };

const FALLBACK_SHAPES: PieceShape[] = ['round', 'chunk', 'ring', 'crumble', 'cube'];
const FALLBACK_COLORS = ['#c0573e', '#7f9b3a', '#d9a441', '#8d5a9e', '#4f8a8b', '#b0704a'];

function normalise(text: string): string {
  return text.toLocaleLowerCase('pt-PT');
}

function match(rules: Rule[], name: string): Rule | undefined {
  const text = normalise(name);
  return rules.find(rule => rule.words.some(word => text.includes(word)));
}

// Small, stable hash of a text, used for colours and placement.
export { hashOf };

// The seeded component types play these roles; any other type is drawn on top.
export function layerOf(typeCode: string): Layer {
  const code = typeCode.toUpperCase();

  if (code.includes('DOUGH') || code.includes('CRUST') || code.includes('BASE_MASSA')) return 'dough';
  if (code.includes('SAUCE') || code.includes('MOLHO')) return 'sauce';
  if (code.includes('CHEESE') || code.includes('QUEIJO')) return 'cheese';
  return 'topping';
}

// The photo, only once it has been prepared (see ingredient-photos.ts).
function photoOf(key: string | undefined): string | null {
  return key && INGREDIENT_PHOTOS.has(key) ? key : null;
}

function layerVisual(layer: Layer, found: Partial<Rule> & { color: string; accent: string }): IngredientVisual {
  const photo = photoOf(found.photo);

  return {
    layer,
    shape: 'crumble',
    color: found.color,
    accent: found.accent,
    photo,
    count: 0,
    size: 0,
    partial: false,
    finish: 'resting',
    scale: photo ? found.scale ?? 1 : 1,
    inner: photo ? found.inner ?? 1 : 1
  };
}

export function visualOf(component: VisualComponent): IngredientVisual {
  const layer = layerOf(component.typeCode);

  if (layer === 'dough') {
    return layerVisual(layer, match(DOUGH_RULES, component.name) ?? DEFAULT_DOUGH);
  }

  if (layer === 'sauce') {
    return layerVisual(layer, match(SAUCE_RULES, component.name) ?? DEFAULT_SAUCE);
  }

  if (layer === 'cheese') {
    return layerVisual(layer, match(CHEESE_RULES, component.name) ?? DEFAULT_CHEESE);
  }

  const rule = match(TOPPING_RULES, component.name);

  if (rule) {
    const photo = photoOf(rule.photo);

    return {
      layer,
      shape: rule.shape,
      color: rule.color,
      accent: rule.accent,
      photo,
      // Without its photo, a topping is drawn with the usual number of pieces,
      // unless it is only ever drawn (olive oil).
      count: rule.count && (photo || !rule.photo) ? rule.count : piecesFor(rule.shape),
      size: rule.size && (photo || !rule.photo) ? rule.size : photo ? 38 : 24,
      partial: Boolean(photo && rule.partial),
      finish: photo ? rule.finish ?? 'resting' : 'resting',
      scale: 1,
      inner: 1
    };
  }

  const hash = hashOf(component.id || component.name);
  const color = FALLBACK_COLORS[hash % FALLBACK_COLORS.length];
  const shape = FALLBACK_SHAPES[(hash >>> 8) % FALLBACK_SHAPES.length];

  return { layer, shape, color, accent: color, photo: null, count: piecesFor(shape), size: 24, partial: false, finish: 'resting', scale: 1, inner: 1 };
}

export interface PiecePlacement {
  x: number;
  y: number;
  rotation: number;
  scale: number;
  // Order in which the piece drops onto the pizza (for the animation).
  index: number;
}

/**
 * Where the pieces of one topping sit on a pizza of the given radius, centred
 * on (0, 0). The same component always lands in the same places, so adding a
 * second topping never moves the first one. A sunflower spiral spreads the
 * pieces evenly; the offset and jitter keep two toppings from overlapping.
 */
export function placePieces(
  componentId: string,
  count: number,
  radius: number,
  scale: [number, number] = [1.15, 1.5]
): PiecePlacement[] {
  const next = seededRandom(hashOf(componentId));
  const offset = next() * Math.PI * 2;
  const golden = Math.PI * (3 - Math.sqrt(5));

  return Array.from({ length: count }, (_, index) => {
    const distance = radius * Math.sqrt((index + 0.5) / count) * (0.88 + next() * 0.12);
    const angle = offset + index * golden + (next() - 0.5) * 0.5;

    return {
      x: Math.cos(angle) * distance,
      y: Math.sin(angle) * distance,
      rotation: Math.round(next() * 360),
      scale: scale[0] + next() * (scale[1] - scale[0]),
      index
    };
  });
}

export interface SpacedPiece {
  x: number;
  y: number;
  // Half the space the piece needs: pieces closer than the sum overlap.
  radius: number;
}

/**
 * Moves pieces apart until they no longer overlap (or the limit of rounds is
 * reached), keeping each one inside a circle of the given radius. Changes the
 * pieces in place. Deterministic: the same pieces always end in the same place.
 */
export function separatePieces(pieces: SpacedPiece[], area: number, rounds = 80): void {
  for (let round = 0; round < rounds; round += 1) {
    let moved = false;

    for (let i = 0; i < pieces.length; i += 1) {
      for (let j = i + 1; j < pieces.length; j += 1) {
        const a = pieces[i];
        const b = pieces[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let distance = Math.hypot(dx, dy);
        const needed = a.radius + b.radius;

        if (distance >= needed) {
          continue;
        }

        if (distance < 0.01) {
          // Same spot: push apart along a fixed, index-based direction.
          dx = Math.cos(i + j);
          dy = Math.sin(i + j);
          distance = 1;
        }

        const push = (needed - distance) / 2;
        a.x -= (dx / distance) * push;
        a.y -= (dy / distance) * push;
        b.x += (dx / distance) * push;
        b.y += (dy / distance) * push;
        moved = true;
      }
    }

    for (const piece of pieces) {
      const limit = Math.max(0, area - piece.radius);
      const distance = Math.hypot(piece.x, piece.y);

      if (distance > limit) {
        piece.x *= limit / distance;
        piece.y *= limit / distance;
      }
    }

    if (!moved) {
      return;
    }
  }
}

// How many pieces each kind of topping puts on the pizza.
export function piecesFor(shape: PieceShape): number {
  switch (shape) {
    case 'round': return 9;
    case 'leaf': return 7;
    case 'kernel': return 18;
    case 'crumble': return 14;
    case 'fish': return 6;
    case 'shrimp': return 7;
    case 'tomato': return 8;
    default: return 10;
  }
}
