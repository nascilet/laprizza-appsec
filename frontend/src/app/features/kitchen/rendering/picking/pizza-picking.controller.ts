import {
  Camera,
  Group,
  Object3D,
  Raycaster,
  Vector2,
} from 'three';

import { PizzaHighlight } from './pizza-highlight';

// Where the pointer is over the canvas (pixels from its top-left corner) and
// the canvas size.
export interface PickPointer {
  x: number;
  y: number;
  width: number;
  height: number;
}

// Told of the pizza under the pointer (null for none) whenever it or the
// pointer changes (VIS11: the information overlay follows the cursor).
export type HoverListener = (pizza: Group | null, pointer: PickPointer | null) => void;

export class PizzaPickingController {
  private readonly raycaster = new Raycaster();
  private readonly pointer = new Vector2();

  private hoveredPizza: Group | null = null;
  private disposed = false;
  // The last pointer position over the canvas (client pixels), or null once
  // it has left it.
  private lastPointer: { clientX: number; clientY: number } | null = null;
  private readonly pizzas: () => readonly Group[];

  constructor(
    private readonly camera: Camera,
    private readonly canvas: HTMLCanvasElement,
    pizzas: readonly Group[] | (() => readonly Group[]),
    private readonly highlight: PizzaHighlight,
    private readonly onHover: HoverListener = () => undefined,
  ) {
    // VIS08 adds and removes pizzas while the plan plays: a function gives
    // the pizzas in the scene at the moment of each pick.
    this.pizzas = typeof pizzas === 'function' ? pizzas : () => pizzas;

    this.canvas.addEventListener(
      'pointermove',
      this.handlePointerMove,
    );

    this.canvas.addEventListener(
      'pointerleave',
      this.handlePointerLeave,
    );
  }

  private readonly handlePointerMove = (
    event: PointerEvent,
  ): void => {
    if (this.disposed) {
      return;
    }
    this.lastPointer = { clientX: event.clientX, clientY: event.clientY };
    this.pick();
  };

  // Picks again where the pointer is: the pizzas move along the line under a
  // still cursor, so the scene calls this as it animates them.
  refresh(): void {
    if (!this.disposed && this.lastPointer) {
      this.pick();
    }
  }

  private pick(): void {
    const { clientX, clientY } = this.lastPointer!;
    const rect = this.canvas.getBoundingClientRect();

    if (rect.width === 0 || rect.height === 0) {
      this.updateHoveredPizza(null, null);
      return;
    }
    const at: PickPointer = { x: clientX - rect.left, y: clientY - rect.top, width: rect.width, height: rect.height };

    // Convert canvas coordinates into normalized device coordinates.
    this.pointer.x =
      ((clientX - rect.left) / rect.width) * 2 - 1;

    this.pointer.y =
      -((clientY - rect.top) / rect.height) * 2 + 1;

    // Update world matrices before raycasting.
    this.camera.updateWorldMatrix(true, false);

    const pizzas = this.pizzas().filter(isShown);

    for (const pizza of pizzas) {
      pizza.updateWorldMatrix(true, true);
    }

    // Cast a ray from the camera through the pointer.
    this.raycaster.setFromCamera(this.pointer, this.camera);

    // Only test pizza objects and their descendants.
    const intersections = this.raycaster.intersectObjects(
      pizzas as Group[],
      true,
    );

    // Find the closest intersected pizza. Three.js also hits hidden meshes
    // (a pizza keeps layers it is not showing yet, such as the melted cheese
    // of the oven, whose pieces can lie outside the crust): only what is
    // shown counts, so the pizza is picked by its own shape.
    const closestIntersection = intersections.find(hit => isShown(hit.object));

    if (!closestIntersection) {
      this.updateHoveredPizza(null, at);
      return;
    }

    const pizza = this.findPizzaRoot(
      closestIntersection.object,
    );

    this.updateHoveredPizza(pizza, at);
  }

  private readonly handlePointerLeave = (): void => {
    this.lastPointer = null;
    this.updateHoveredPizza(null, null);
  };

  private findPizzaRoot(
    object: Object3D,
  ): Group | null {
    let current: Object3D | null = object;

    while (current) {
      if (
        current instanceof Group &&
        current.userData['isPizza'] === true
      ) {
        return current;
      }

      current = current.parent;
    }

    return null;
  }

  private updateHoveredPizza(
    pizza: Group | null,
    at: PickPointer | null,
  ): void {
    const changed = this.hoveredPizza !== pizza;
    if (changed) {
      if (pizza) {
        this.highlight.apply(pizza);
      } else {
        this.highlight.clear();
      }
      this.hoveredPizza = pizza;
    }
    // Over a pizza the overlay follows the cursor; it hides once.
    if (pizza || changed) {
      this.onHover(pizza, pizza ? at : null);
    }
  }

  // A pizza leaves the scene: drop its highlight before its materials go.
  release(pizza: Group): void {
    if (this.hoveredPizza === pizza) {
      this.updateHoveredPizza(null, null);
    }
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }

    this.canvas.removeEventListener(
      'pointermove',
      this.handlePointerMove,
    );

    this.canvas.removeEventListener(
      'pointerleave',
      this.handlePointerLeave,
    );

    this.highlight.clear();
    if (this.hoveredPizza) {
      this.onHover(null, null);
    }
    this.hoveredPizza = null;
    this.lastPointer = null;
    this.disposed = true;
  }
}

// Hidden pizzas (or pizzas in a hidden group) cannot be picked.
function isShown(object: Object3D): boolean {
  for (let current: Object3D | null = object; current; current = current.parent) {
    if (!current.visible) {
      return false;
    }
  }
  return true;
}
