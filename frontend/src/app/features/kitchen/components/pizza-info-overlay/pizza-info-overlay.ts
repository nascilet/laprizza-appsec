import { afterRenderEffect, Component, ElementRef, input, viewChild } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';

import type { PizzaHover } from '../../models/pizza-hover-info.model';

// Gap between the cursor and the card, and the margin kept from the edges
// of the 3D view (pixels).
const CURSOR_GAP = 16;
const EDGE_MARGIN = 8;

// VIS11: a floating card near the cursor with the pizza under it. It never
// takes the pointer (the picking goes on underneath) and stays inside the
// 3D view: it moves to the other side of the cursor near an edge.
@Component({
  selector: 'app-pizza-info-overlay',
  standalone: true,
  imports: [TranslocoPipe],
  templateUrl: './pizza-info-overlay.html',
  styleUrl: './pizza-info-overlay.scss',
})
export class PizzaInfoOverlay {
  readonly hover = input.required<PizzaHover>();

  private readonly card = viewChild.required<ElementRef<HTMLElement>>('card');

  constructor() {
    // Placed once its size is known, straight on the element.
    afterRenderEffect({
      write: () => {
        const element = this.card().nativeElement;
        const { left, top } = placeCard(this.hover(), element.offsetWidth, element.offsetHeight);
        element.style.transform = `translate(${left}px, ${top}px)`;
      },
    });
  }
}

// Below and right of the cursor; on the other side when it would go past an
// edge; always within the view.
export function placeCard(hover: PizzaHover, width: number, height: number): { left: number; top: number } {
  const along = (at: number, size: number, room: number) => {
    let start = at + CURSOR_GAP;
    if (start + size > room - EDGE_MARGIN) {
      start = at - CURSOR_GAP - size;
    }
    return Math.max(EDGE_MARGIN, Math.min(start, room - size - EDGE_MARGIN));
  };
  return { left: along(hover.x, width, hover.width), top: along(hover.y, height, hover.height) };
}
