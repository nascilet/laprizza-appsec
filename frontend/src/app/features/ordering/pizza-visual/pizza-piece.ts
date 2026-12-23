import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import type { PieceShape } from '../../../shared/pizza-visual/ingredient-visuals';

/**
 * WEB08: one piece of a topping (a pepperoni slice, an olive ring...), drawn
 * around (0, 0) in about 24 units. Used inside an <svg>, on a <g> element.
 */
@Component({
  selector: 'g[appPizzaPiece]',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (shape()) {
      @case ('round') {
        <svg:circle r="11" [attr.fill]="color()" [attr.stroke]="accent()" stroke-width="1.2" />
        <svg:circle cx="-4" cy="-3" r="1.6" [attr.fill]="accent()" opacity="0.7" />
        <svg:circle cx="3.5" cy="2" r="1.3" [attr.fill]="accent()" opacity="0.7" />
        <svg:circle cx="1" cy="-6" r="1.1" fill="#fff" opacity="0.18" />
      }
      @case ('ring') {
        <svg:circle r="7.5" fill="none" [attr.stroke]="color()" stroke-width="4" />
        <svg:circle r="5.2" fill="none" [attr.stroke]="accent()" stroke-width="1" opacity="0.8" />
      }
      @case ('mushroom') {
        <svg:path d="M-11 1 Q-11 -10 0 -10 Q11 -10 11 1 Z" [attr.fill]="color()" [attr.stroke]="accent()" stroke-width="1" />
        <svg:path d="M-4 1 L-3 9 Q0 11 3 9 L4 1 Z" [attr.fill]="color()" [attr.stroke]="accent()" stroke-width="1" />
        <svg:path d="M-7 -2 Q0 -5 7 -2" fill="none" [attr.stroke]="accent()" stroke-width="0.8" opacity="0.7" />
      }
      @case ('leaf') {
        <svg:path d="M-12 0 Q-4 -9 12 0 Q-4 9 -12 0 Z" [attr.fill]="color()" />
        <svg:path d="M-11 0 L10 0" [attr.stroke]="accent()" stroke-width="1" />
      }
      @case ('chunk') {
        <svg:rect x="-9" y="-6" width="18" height="12" rx="3.5" [attr.fill]="color()" />
        <svg:path d="M-7 -1 Q0 -4 7 1" fill="none" [attr.stroke]="accent()" stroke-width="2.2" stroke-linecap="round" />
      }
      @case ('cube') {
        <svg:rect x="-5.5" y="-5.5" width="11" height="11" rx="2" [attr.fill]="color()" [attr.stroke]="accent()" stroke-width="1.2" />
        <svg:path d="M-3 -3 L3 3" [attr.stroke]="accent()" stroke-width="0.8" opacity="0.6" />
      }
      @case ('kernel') {
        <svg:ellipse rx="3.2" ry="4.2" [attr.fill]="color()" [attr.stroke]="accent()" stroke-width="0.8" />
      }
      @case ('shrimp') {
        <svg:path d="M-8 4 Q-10 -8 2 -8 Q10 -7 9 2" fill="none" [attr.stroke]="color()" stroke-width="6" stroke-linecap="round" />
        <svg:path d="M-6 -3 L-2 -6 M1 -7 L3 -3 M6 -5 L5 -1" [attr.stroke]="accent()" stroke-width="1" />
      }
      @case ('fish') {
        <svg:path d="M-11 0 Q-2 -4 8 0 Q-2 4 -11 0 Z" [attr.fill]="color()" />
        <svg:path d="M8 0 L12 -3 L12 3 Z" [attr.fill]="color()" />
        <svg:path d="M-8 0 L6 0" [attr.stroke]="accent()" stroke-width="0.8" />
      }
      @case ('tomato') {
        <svg:circle r="8.5" [attr.fill]="color()" />
        <svg:circle r="5.5" [attr.fill]="accent()" />
        <svg:circle cx="-2" cy="-1" r="1" fill="#f8e3b0" />
        <svg:circle cx="2" cy="1.5" r="1" fill="#f8e3b0" />
        <svg:circle cx="1.5" cy="-2.5" r="0.9" fill="#f8e3b0" />
      }
      @case ('nut') {
        <svg:path d="M-8 -2 Q-7 -8 0 -7 Q8 -8 8 -1 Q9 6 1 7 Q-8 8 -8 -2 Z" [attr.fill]="color()" />
        <svg:path d="M-4 -4 Q0 0 -3 4 M3 -4 Q0 0 4 4" fill="none" [attr.stroke]="accent()" stroke-width="1" />
      }
      @case ('drizzle') {
        <svg:ellipse rx="12" ry="5" [attr.fill]="color()" opacity="0.42" />
        <svg:ellipse cx="-3" cy="-1.5" rx="4" ry="1.4" [attr.fill]="accent()" opacity="0.55" />
      }
      @default {
        <svg:path d="M-7 -4 L-1 -8 L7 -5 L8 3 L1 8 L-7 5 Z" [attr.fill]="color()" />
        <svg:circle cx="1" cy="0" r="2" [attr.fill]="accent()" opacity="0.8" />
      }
    }
  `
})
export class PizzaPiece {
  readonly shape = input.required<PieceShape>();
  readonly color = input.required<string>();
  readonly accent = input.required<string>();
}
