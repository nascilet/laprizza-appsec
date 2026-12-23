// VIS08: the overhead dough dispenser. One crust waits at the bottom of the
// glass tube; when it drops out onto the belt, the next one falls from the
// top of the tube to its place if there are still pizzas to make.

import type { Group } from 'three';

import { clamp01 } from '../../../../shared/math/numeric';
import { layerOf } from '../../../../shared/pizza-visual/ingredient-visuals';
import type { PizzaFrame } from '../../domain/plan-playback';
import type { AssemblyLineRig } from '../assembly-line/assembly-line-rig';
import { PizzaModel } from '../assembly-line/pizza';

// Of a drop (0..1): the crust falls out of the outlet onto the belt by
// DROP_FALL; the next one falls down the tube to its place from REFILL_START.
export const DROP_FALL = 0.45;
const REFILL_START = 0.35;
// How far (model units) the next crust falls down the tube to its place.
const TUBE_FALL = 0.8;

export class DispenserAnimation {
  // The crust waiting in the tube: the dough (on its pan) of the next pizza,
  // the same as the one that will drop out.
  private waiting: { id: string; model: PizzaModel } | null = null;

  constructor(private readonly rig: AssemblyLineRig, private readonly layer: Group) {}

  // The crust at `p` (0..1) of its drop: straight down from the outlet onto
  // the belt, relaxing from its size in the tube to its own.
  dropCrust(model: PizzaModel, p: number): void {
    const start = this.rig.trackStart;
    const fallen = Math.min(1, p / DROP_FALL);
    model.group.position.copy(this.rig.dispenser.dropFrom).lerp(start, fallen ** 2);
    model.group.position.x = start.x;
    model.group.position.y = start.y;
    const fit = this.crustFit(model);
    model.group.scale.setScalar(fit + (1 - fit) * fallen);
  }

  // `drop`: how far the crust dropping now is (null: none); `next`: the next
  // pizza to come out of the dispenser.
  pose(drop: number | null, next: PizzaFrame | null): void {
    const crust = this.rig.dispenser.crust;
    if (!crust) {
      return;
    }
    // The model's own disc only marks where the crust waits.
    crust.node.visible = false;
    const refill = drop === null ? 1 : (drop - REFILL_START) / (1 - REFILL_START);
    // Falling, faster and faster, and stopping at the bottom.
    crust.node.position.y = crust.restY + TUBE_FALL * (1 - clamp01(refill) ** 2);
    if (!next || refill <= 0) {
      if (this.waiting) {
        this.waiting.model.group.visible = false;
      }
      return;
    }
    const id = next.pizza.workItemId;
    if (this.waiting?.id !== id) {
      this.waiting?.model.dispose();
      const dough = next.pizza.components.filter(component => layerOf(component.typeCode) === 'dough');
      const model = new PizzaModel({ key: `${id}:dispenser`, doughUnits: next.pizza.doughUnits, components: dough });
      model.setAllDeposited();
      model.group.name = 'dispenser-crust';
      // Whose crust it is: the next pizza of the plan to come out.
      model.group.userData['workItemId'] = id;
      this.layer.add(model.group);
      this.waiting = { id, model };
    }
    const group = this.waiting.model.group;
    group.visible = true;
    this.rig.line.updateMatrixWorld(true);
    this.rig.line.worldToLocal(crust.node.getWorldPosition(group.position));
    group.scale.setScalar(this.crustFit(this.waiting.model));
  }

  reset(): void {
    this.waiting?.model.dispose();
    this.waiting = null;
  }

  // How much a crust is shrunk to fit in the dispenser tube: never, with the
  // tube of the model (wide enough for the largest crust); only a narrower
  // tube from another model would shrink it.
  private crustFit(model: PizzaModel): number {
    return Math.min(1, (this.rig.dispenser.tubeRadius * 0.92) / (model.radius * 1.07));
  }
}
