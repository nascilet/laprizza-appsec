import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { visualOf, type VisualComponent } from '../../../shared/pizza-visual/ingredient-visuals';
import { PizzaPiece } from './pizza-piece';

/**
 * WEB08: a small picture of one ingredient, drawn the same way as on the
 * pizza: a dough disc, a bowl of sauce, grated cheese or a few pieces of a
 * topping. Decorative: the ingredient name is always shown next to it.
 */
@Component({
  selector: 'app-ingredient-icon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PizzaPiece],
  template: `
    <svg viewBox="-32 -32 64 64" aria-hidden="true" focusable="false">
      <circle r="30" class="plate" />
      @let v = visual();
      @if (v.photo) {
        <image [attr.href]="'/images/ingredients/' + v.photo + '-icon.webp'" x="-25" y="-25" width="50" height="50" />
      } @else {
      @switch (v.layer) {
        @case ('dough') {
          <circle r="22" [attr.fill]="v.color" />
          <circle r="17" [attr.fill]="v.color" [attr.stroke]="v.accent" stroke-width="1.5" stroke-opacity="0.45" />
          <circle cx="-6" cy="-4" r="1.2" [attr.fill]="v.accent" opacity="0.5" />
          <circle cx="5" cy="6" r="1.2" [attr.fill]="v.accent" opacity="0.5" />
          <circle cx="7" cy="-7" r="1" [attr.fill]="v.accent" opacity="0.5" />
        }
        @case ('sauce') {
          <circle r="22" fill="#f4efe8" />
          <path d="M-17 -2 Q-18 -16 -2 -17 Q15 -18 17 -3 Q19 14 1 17 Q-16 18 -17 -2 Z" [attr.fill]="v.color" />
          <ellipse cx="-6" cy="-7" rx="5" ry="3" fill="#fff" opacity="0.25" />
        }
        @case ('cheese') {
          @for (s of strands; track $index) {
            <line [attr.x1]="s[0]" [attr.y1]="s[1]" [attr.x2]="s[2]" [attr.y2]="s[3]"
                  [attr.stroke]="$index % 3 === 0 ? v.accent : v.color" stroke-width="3" stroke-linecap="round" />
          }
        }
        @default {
          <g transform="translate(-9 -7) rotate(-15)"><g appPizzaPiece [shape]="v.shape" [color]="v.color" [accent]="v.accent"></g></g>
          <g transform="translate(9 -5) rotate(40)"><g appPizzaPiece [shape]="v.shape" [color]="v.color" [accent]="v.accent"></g></g>
          <g transform="translate(0 10) rotate(110)"><g appPizzaPiece [shape]="v.shape" [color]="v.color" [accent]="v.accent"></g></g>
        }
      }
      }
    </svg>
  `,
  styles: `
    :host { display: inline-block; width: 56px; height: 56px; }
    svg { width: 100%; height: 100%; display: block; }
    .plate { fill: #2b1a15; stroke: rgba(255, 244, 234, 0.12); stroke-width: 1; }
  `
})
export class IngredientIcon {
  readonly component = input.required<VisualComponent>();

  readonly visual = computed(() => visualOf(this.component()));

  // Grated cheese pile.
  readonly strands: number[][] = [
    [-16, -6, -6, -12], [-12, 4, -2, -4], [-4, -14, 8, -10], [2, -2, 14, -8], [-14, 12, -4, 6],
    [-2, 8, 10, 14], [6, 2, 17, 4], [-8, -2, 2, 2], [4, -16, 12, -14], [-10, 16, 2, 18]
  ];
}
