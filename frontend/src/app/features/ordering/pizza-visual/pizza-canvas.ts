import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import {
  hashOf,
  placePieces,
  separatePieces,
  visualOf,
  type IngredientVisual,
  type PiecePlacement,
  type VisualComponent
} from '../../../shared/pizza-visual/ingredient-visuals';
import { PizzaPiece } from './pizza-piece';

interface DrawnLayer {
  component: VisualComponent;
  visual: IngredientVisual;
}

interface DrawnTopping extends DrawnLayer {
  pieces: PiecePlacement[];
}

interface Strand {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
}

let nextCanvasId = 0;

const CRUST = 170;
const SAUCE = 146;
const TOPPING_AREA = 122;
// Photographed toppings spread to the edge of the cheese, as on a real pizza.
const PHOTO_TOPPING_AREA = 132;
// Space a piece keeps around its centre, as a share of its picture size: the
// photographed ingredient fills about 80% of its square.
const SPACING = 0.4;

// Deterministic values in [0, 1) from a seed and an index.
function noise(seed: number, index: number): number {
  return (hashOf(`${seed}:${index}`) % 10_000) / 10_000;
}

// A slightly irregular circle, like sauce spread with a spoon.
function wobblyCircle(radius: number, seed: number): string {
  const steps = 36;
  const points = Array.from({ length: steps }, (_, index) => {
    const angle = (index / steps) * Math.PI * 2;
    const r = radius * (0.95 + noise(seed, index) * 0.07);
    return [Math.cos(angle) * r, Math.sin(angle) * r];
  });

  return `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L')} Z`;
}

function strands(seed: number, count: number, radius: number): Strand[] {
  return Array.from({ length: count }, (_, index) => {
    const distance = radius * Math.sqrt(noise(seed, index * 3));
    const angle = noise(seed, index * 3 + 1) * Math.PI * 2;
    const direction = noise(seed, index * 3 + 2) * Math.PI;
    const length = 9 + noise(seed, index * 5) * 12;
    const x = Math.cos(angle) * distance;
    const y = Math.sin(angle) * distance;

    return {
      x1: x,
      y1: y,
      x2: x + Math.cos(direction) * length,
      y2: y + Math.sin(direction) * length,
      width: 3.6 + noise(seed, index * 7) * 2.4
    };
  });
}

/**
 * WEB08: the pizza being built, drawn in SVG. Each component type is a layer
 * (dough, sauce, cheese, toppings). A layer that appears is animated once;
 * layers already on the pizza stay where they are, so the pizza grows one
 * choice at a time. With prefers-reduced-motion the animations are skipped.
 */
@Component({
  selector: 'app-pizza-canvas',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PizzaPiece],
  templateUrl: './pizza-canvas.html',
  styleUrl: './pizza-canvas.scss'
})
export class PizzaCanvas {
  readonly components = input<VisualComponent[]>([]);
  // Accessible description of the pizza, e.g. its name and ingredients.
  readonly label = input('');

  private readonly drawn = computed<DrawnLayer[]>(() =>
    this.components().map(component => ({ component, visual: visualOf(component) })));

  readonly doughs = computed(() => this.drawn().filter(layer => layer.visual.layer === 'dough'));
  readonly sauces = computed(() => this.drawn().filter(layer => layer.visual.layer === 'sauce'));
  readonly cheeses = computed(() => this.drawn().filter(layer => layer.visual.layer === 'cheese')
    .map(layer => ({ ...layer, strands: strands(hashOf(layer.component.id), 150, SAUCE - 16) })));

  readonly toppings = computed<DrawnTopping[]>(() => {
    const toppings = this.drawn()
      .filter(layer => layer.visual.layer === 'topping')
      .map(layer => ({
        ...layer,
        // Photos have their real size; drawn pieces vary a little more.
        pieces: layer.visual.photo
          ? placePieces(layer.component.id, layer.visual.count, PHOTO_TOPPING_AREA * this.inner() - layer.visual.size / 4, [0.88, 1.08])
          : placePieces(layer.component.id, layer.visual.count, TOPPING_AREA)
      }));

    // Toppings never lie on top of one another; only leaves (basil, rocket),
    // herbs and olive oil may.
    const spaced = toppings
      .filter(topping => topping.visual.shape !== 'leaf' && topping.visual.shape !== 'drizzle')
      .flatMap(topping => topping.pieces.map(piece => ({
        piece,
        x: piece.x,
        y: piece.y,
        radius: topping.visual.size * piece.scale * SPACING
      })));

    separatePieces(spaced, PHOTO_TOPPING_AREA * this.inner() + 6);
    spaced.forEach(item => {
      item.piece.x = item.x;
      item.piece.y = item.y;
    });

    return toppings;
  });

  // Ids of the SVG gradients and filter, unique per canvas on the page.
  readonly uid = `pz${(nextCanvasId += 1)}`;

  url(name: string): string {
    return `url(#${this.uid}-${name})`;
  }


  readonly crust = CRUST;

  // Radius of each photographed layer, so they sit inside one another.
  // The sauce and cheese photos are a little larger than the area they cover:
  // their masks (see the template) cut an uneven edge inside the photo.
  // Each dough has its own rim: the layers inside it follow its inner size.
  private readonly fit = computed(() => this.doughs()[0]?.visual ?? { scale: 1, inner: 1 });
  private readonly inner = computed(() => this.fit().inner);

  readonly photoRadius = computed(() => ({
    dough: (CRUST + 4) * this.fit().scale,
    sauce: (SAUCE + 10) * this.inner(),
    cheese: (SAUCE + 2) * this.inner()
  }));

  readonly finishFilter = { resting: 'rest-shadow', softened: 'softened', roasted: 'roasted', melted: 'melted' } as const;

  photoUrl(key: string): string {
    return `/images/ingredients/${key}.webp`;
  }
  readonly sauceRadius = SAUCE;

  saucePath(id: string): string {
    return wobblyCircle(SAUCE, hashOf(id));
  }

  // Melted cheese under the grated strands.
  meltPath(id: string): string {
    return wobblyCircle(SAUCE - 18, hashOf(`melt:${id}`));
  }

  // Flour speckles on the dough, fixed for the whole page.
  readonly speckles = Array.from({ length: 40 }, (_, index) => ({
    x: (noise(7, index) - 0.5) * 2 * CRUST * 0.8,
    y: (noise(11, index) - 0.5) * 2 * CRUST * 0.8,
    r: 1 + noise(13, index) * 1.6
  })).filter(dot => Math.hypot(dot.x, dot.y) < CRUST - 18);

  pieceTransform(piece: PiecePlacement): string {
    return `translate(${piece.x.toFixed(1)} ${piece.y.toFixed(1)}) rotate(${piece.rotation}) scale(${piece.scale.toFixed(2)})`;
  }
}
