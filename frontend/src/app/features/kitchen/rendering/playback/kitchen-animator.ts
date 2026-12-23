// VIS08: draws a playback frame on the assembly line.

import { Group, Mesh, MeshBasicMaterial, TorusGeometry } from 'three';

import { layerOf } from '../../../../shared/pizza-visual/ingredient-visuals';
import {
  depositProgress,
  depositSeconds,
  depositShown,
  depositSteps,
  dropShare,
  type DepositKind,
  pouring,
  stopsFor,
  trackPlacements,
  trackState,
  travelFor,
  type DepositStep,
  type Stop,
  type StepSeconds,
  type TrackPlacement,
  type TrackState,
} from '../../domain/assembly-track';
import { stockedStations, type StationPlan } from '../../domain/arm-stations';
import type { KitchenConfiguration } from '../../models/kitchen-config.model';
import { PIZZA_HOVER_INFO, type PizzaHoverInfo } from '../../models/pizza-hover-info.model';
import type { KitchenSchedule } from '../../domain/kitchen-schedule';
import type { PizzaFrame, PlaybackFrame } from '../../domain/plan-playback';
import type { AssemblyLineRig, OvenRig } from '../assembly-line/assembly-line-rig';
import { PizzaModel } from '../assembly-line/pizza';
import { ArmAnimation, type OnBelt } from './arm-animation';
import { slideBelt } from './belt-surface';
import { DispenserAnimation, DROP_FALL } from './dispenser-animation';
import { type ExitingPizza, OvenAnimation, type OvenTarget } from './oven-animation';
import { StationMarkers } from './station-markers';

interface LivePizza {
  model: PizzaModel;
  steps: DepositStep[];
  // Where the belt stops it, under the arms it needs, and how long each arm
  // takes for each of its ingredients (at the arms' own pace).
  stops: Stop[];
  secondsOf: StepSeconds;
  ring: Mesh;
  // Last track position, and last distance along the way into the oven
  // (to move the belt with it).
  lastS: number | null;
  lastSlide: number | null;
}

// VIS13: what moves on the line this frame, for its sounds. Nothing moves
// while the playback is paused or rewound.
export interface LineActivity {
  beltRunning: boolean;
  // The arms laying an ingredient (and what kind), those moving, the grippers
  // closing on their pieces, those with a topping piece just landed, and the
  // arm loading an oven.
  workingArms: Array<{ arm: number; kind: DepositKind }>;
  armsMoving: number[];
  armsGripped: number[];
  toppingsLanded: number[];
  loaderWorking: boolean;
  // The ovens whose belt carries a pizza in or out, and those baking one.
  ovenBelts: number[];
  ovensBaking: number[];
  // A crust has just landed on the belt.
  crustLanded: boolean;
}

const IDLE: LineActivity = {
  beltRunning: false, workingArms: [], armsMoving: [], armsGripped: [], toppingsLanded: [], loaderWorking: false, ovenBelts: [], ovensBaking: [], crustLanded: false,
};

// What the animation looks up in a schedule, indexed once per schedule.
interface ScheduleIndex {
  schedule: KitchenSchedule;
  stations: StationPlan;
  // Who assembles each pizza.
  assembler: Map<string, string>;
  // The oven of each oven resource.
  ovenOf: Map<string, OvenRig>;
}

export class KitchenAnimator {
  // The VIS03 showcase pizzas are shown only in the static viewer. Once a
  // playback is attached, an empty line means there is nothing to play
  // (blocked or unavailable plan); idle pizzas would look like work.
  idleShowcase = true;
  activity: LineActivity = IDLE;

  private readonly live = new Map<string, LivePizza>();
  private readonly layer = new Group();
  private readonly ringGeometry = new TorusGeometry(1, 0.035, 6, 40);
  private readonly idleRing = new MeshBasicMaterial({ visible: false });
  private readonly dispenser: DispenserAnimation;
  private readonly arms: ArmAnimation;
  private readonly ovens: OvenAnimation;
  private readonly markers: StationMarkers;
  private index: ScheduleIndex | null = null;
  private lastT: number | null = null;
  private lastDrop: number | null = null;

  constructor(
    private readonly rig: AssemblyLineRig,
    config: KitchenConfiguration,
    private readonly onRemove: (pizza: Group) => void = () => undefined,
  ) {
    this.layer.name = 'vis08-playback';
    rig.line.add(this.layer);
    this.dispenser = new DispenserAnimation(rig, this.layer);
    this.arms = new ArmAnimation(rig, this.layer);
    this.ovens = new OvenAnimation(rig);
    this.markers = new StationMarkers(rig, config, this.layer);
  }

  // The pizzas currently shown (for picking).
  get pizzas(): Group[] {
    return [...this.live.values()].map(entry => entry.model.group);
  }

  // Slots of each oven placement, by index.
  get ovenSlots(): number[] {
    const slots: number[] = [];
    this.rig.ovens.forEach(oven => {
      slots[oven.index] = oven.slots.length;
    });
    return Array.from(slots, count => count ?? 0);
  }

  // How full each oven is now (busy slots / capacity), for its fire.
  ovenHeat(ovenIndex: number): number {
    return this.markers.heatOf(ovenIndex);
  }

  get animating(): boolean {
    return this.index !== null;
  }

  update(schedule: KitchenSchedule | null, frame: PlaybackFrame | null): void {
    if (schedule !== (this.index?.schedule ?? null)) {
      this.reset();
      if (schedule) {
        this.index = this.indexSchedule(schedule);
        this.markers.build(schedule);
        this.rig.stations?.fill(this.index.stations);
      }
    }
    if (this.rig.showcase) {
      this.rig.showcase.visible = schedule === null && this.idleShowcase;
    }
    const index = this.index;
    if (!index || !frame) {
      this.activity = IDLE;
      return;
    }
    const advancing = this.lastT !== null && frame.t > this.lastT;

    const shown = frame.pizzas.filter(pizza => pizza.phase !== 'pending' && pizza.phase !== 'done');
    const shownIds = new Set(shown.map(pizza => pizza.pizza.workItemId));
    for (const id of [...this.live.keys()]) {
      if (!shownIds.has(id)) {
        this.remove(id);
      }
    }

    const maxRadius = shown.reduce((max, pizza) => Math.max(max, this.ensure(pizza, index).model.radius), 0.17);
    const gap = (2 * maxRadius + 0.04) / Math.max(0.5, this.rig.trackLength);
    const track = new Map(trackPlacements(shown, gap, (pizza, p) => this.stateOf(this.ensure(pizza, index), pizza, p).s)
      .map(placement => [placement.workItemId, placement]));
    const exiting: ExitingPizza[] = [];
    const onBelt: OnBelt[] = [];
    let dropping: number | null = null;
    let beltTravel = 0;
    this.ovens.beginFrame();

    for (const pizza of shown) {
      const entry = this.ensure(pizza, index);
      const { model } = entry;
      model.group.visible = true;
      model.group.scale.setScalar(1);
      model.group.quaternion.identity();
      entry.ring.visible = false;
      const onLine = pizza.phase === 'assembling' || pizza.phase === 'staged';
      if (!onLine) {
        entry.lastS = null;
      }
      if (pizza.phase !== 'cooking') {
        entry.lastSlide = null;
      }

      if (onLine) {
        const placement = track.get(pizza.pizza.workItemId);
        if (!placement || placement.inDispenser) {
          model.group.visible = false;
          continue;
        }
        const progress = this.placeOnTrack(entry, placement, pizza);
        if (placement.drop !== null) {
          dropping = placement.drop;
        } else if (entry.lastS !== null) {
          beltTravel = Math.max(beltTravel, (placement.s - entry.lastS) * this.rig.trackLength);
        }
        entry.lastS = placement.drop === null ? placement.s : null;
        onBelt.push({ s: placement.s, steps: entry.steps, progress, position: model.group.position.clone(), model });

        const owner = index.assembler.get(pizza.pizza.workItemId);
        const ring = owner ? this.markers.ringOf(owner) : null;
        if (ring && pizza.phase === 'assembling') {
          entry.ring.material = ring;
          entry.ring.scale.setScalar(model.radius + 0.012);
          entry.ring.visible = true;
        }
        continue;
      }

      const target = this.slotOf(pizza, index);
      model.setAllDeposited();
      if (!target) {
        model.group.visible = false;
      } else if (pizza.phase === 'cooking') {
        model.setBake(pizza.cookingProgress);
        const moved = this.ovens.placeInOven(model, pizza, target, entry.lastSlide);
        entry.lastSlide = moved.slide;
        beltTravel = Math.max(beltTravel, moved.beltTravel);
      } else {
        model.setBake(1);
        exiting.push({ model, frame: pizza, target });
      }
    }

    this.ovens.placeOnExitTables(exiting);

    this.arms.pose(onBelt, frame.t);
    this.ovens.poseLoader();
    this.dispenser.pose(dropping, nextOutOfDispenser(frame, track));
    this.arms.showSauceLevels(frame, index.stations);
    this.ovens.runBelts(this.lastT !== null ? frame.t - this.lastT : 0);
    this.moveBelt(frame.t, beltTravel);
    this.markers.update(frame);

    this.activity = advancing ? {
      beltRunning: beltTravel > 0,
      workingArms: armsAtWork(onBelt, step => this.arms.kindOf(step.armIndex, step)),
      armsMoving: this.arms.moving,
      armsGripped: this.arms.gripped,
      toppingsLanded: this.arms.landed,
      loaderWorking: this.ovens.loaderBusy,
      ovenBelts: this.ovens.runningBelts,
      ovensBaking: this.ovens.bakingOvens,
      crustLanded: dropping !== null && dropping >= DROP_FALL && (this.lastDrop ?? 0) < DROP_FALL,
    } : IDLE;
    this.lastDrop = dropping;
  }

  dispose(): void {
    this.reset();
    this.arms.dispose();
    this.markers.dispose();
    this.layer.removeFromParent();
    this.ringGeometry.dispose();
    this.idleRing.dispose();
    if (this.rig.showcase) {
      this.rig.showcase.visible = true;
    }
  }

  private indexSchedule(schedule: KitchenSchedule): ScheduleIndex {
    const ovens = new Map(this.rig.ovens.map(oven => [oven.index, oven]));
    const ovenOf = new Map<string, OvenRig>();
    for (const resource of schedule.resources) {
      const oven = resource.ovenIndex === null ? undefined : ovens.get(resource.ovenIndex);
      if (oven) {
        ovenOf.set(resource.id, oven);
      }
    }
    return {
      schedule,
      stations: stockedStations(this.rig.arms.length, schedule.pizzas.map(pizza => pizza.components)),
      assembler: new Map(schedule.activities
        .filter(activity => activity.activity === 'ASSEMBLY')
        .map(activity => [activity.workItemId, activity.resourceId])),
      ovenOf,
    };
  }

  private reset(): void {
    for (const id of [...this.live.keys()]) {
      this.remove(id);
    }
    this.dispenser.reset();
    this.markers.clear();
    this.rig.stations?.fill(null);
    this.arms.reset();
    this.lastT = null;
    this.lastDrop = null;
    this.index = null;
    this.activity = IDLE;
  }

  private ensure(frame: PizzaFrame, index: ScheduleIndex): LivePizza {
    const id = frame.pizza.workItemId;
    let entry = this.live.get(id);
    if (!entry) {
      const model = new PizzaModel({ key: id, doughUnits: frame.pizza.doughUnits, components: frame.pizza.components });
      const info: PizzaHoverInfo = {
        workItemId: id,
        kind: frame.pizza.kind,
        orderNumber: frame.pizza.kind === 'REGULAR' ? frame.pizza.orderNumber : null,
        name: frame.pizza.name,
        sizeName: frame.pizza.sizeName || null,
        ingredients: frame.pizza.components.map(component => component.name),
      };
      Object.assign(model.group.userData, {
        workItemId: id,
        orderNumber: frame.pizza.orderNumber,
        pizzaName: frame.pizza.name,
        [PIZZA_HOVER_INFO]: info,
      });
      const ring = new Mesh(this.ringGeometry, this.idleRing);
      ring.name = 'assignment-ring';
      ring.position.z = 0.004;
      ring.visible = false;
      model.group.add(ring);
      this.layer.add(model.group);
      const steps = depositSteps(frame.pizza.components, index.stations);
      const secondsOf: StepSeconds = step => step.armIndex === null ? 0 : depositSeconds(
        this.arms.kindOf(step.armIndex, step), model.pieceCount(step.componentIndex) || undefined, frame.pizza.doughUnits);
      const stops = stopsFor(steps, this.rig.arms.map(arm => arm.trackS), secondsOf);
      entry = { model, steps, stops, secondsOf, ring, lastS: null, lastSlide: null };
      this.live.set(id, entry);
    }
    return entry;
  }

  private remove(id: string): void {
    const entry = this.live.get(id);
    if (!entry) {
      return;
    }
    this.onRemove(entry.model.group);
    entry.ring.removeFromParent();
    entry.model.dispose();
    this.live.delete(id);
  }

  // Puts the pizza on the belt and shows what the arms have put on it so far.
  // Returns how far each deposit step is done.
  private placeOnTrack(entry: LivePizza, placement: TrackPlacement, frame: PizzaFrame): number[] {
    const { model } = entry;
    this.rig.trackPoint(placement.s, model.group.position);
    if (placement.drop !== null) {
      this.dispenser.dropCrust(model, placement.drop);
    }
    model.setBake(0);
    if (frame.phase === 'staged') {
      model.setAllDeposited();
      return entry.steps.map(() => 1);
    }
    // Where it is in its stops; held back behind another pizza, it has only
    // done the stops it has really reached.
    const share = dropShare(frame);
    const p = placement.drop !== null ? 0 : Math.max(0, (frame.assemblyProgress - share) / (1 - share));
    let state = this.stateOf(entry, frame, p);
    if (placement.s < state.s - 1e-3) {
      state = { s: placement.s, stop: -1, u: 0, done: entry.stops.filter(stop => stop.s < placement.s - 1e-3).length };
    }
    const progress = depositProgress(entry.steps, entry.stops, state, entry.secondsOf);
    entry.steps.forEach((step, stepIndex) => {
      // An arm shows its ingredient as it lands on the pizza.
      const shown = step.armIndex === null || layerOf(step.component.typeCode) === 'dough'
        ? progress[stepIndex]
        : depositShown(this.arms.kindOf(step.armIndex, step), progress[stepIndex], model.pieceCount(step.componentIndex));
      model.setDeposit(step.componentIndex, shown);
    });
    return progress;
  }

  // Where the pizza is in its stops at part p of its assembly after the
  // drop: the arms take what they need at their pace, the belt the rest.
  private stateOf(entry: LivePizza, frame: PizzaFrame, p: number): TrackState {
    const planned = frame.assembly ? frame.assembly.endS - frame.assembly.startS : 0;
    return trackState(entry.stops, p, travelFor(planned * (1 - dropShare(frame)), entry.stops));
  }

  private slotOf(frame: PizzaFrame, index: ScheduleIndex): OvenTarget | null {
    const cooking = frame.cooking;
    const oven = cooking ? index.ovenOf.get(cooking.resourceId) : undefined;
    const slot = oven && cooking?.slot != null ? oven.slots[cooking.slot - 1] : undefined;
    return oven && slot ? { oven, slot } : null;
  }

  // The belt moves with the pizzas on it: its texture slides by the distance
  // they travelled (metres) since the last frame.
  private moveBelt(t: number, metres: number): void {
    const forward = this.lastT !== null && t > this.lastT;
    this.lastT = t;
    const material = this.rig.beltMaterial;
    if (!forward || !material?.map || metres === 0 || this.rig.beltLength <= 0) {
      return;
    }
    slideBelt(material, (metres / this.rig.beltLength) * material.map.repeat.x);
  }
}

// The arms with an ingredient half laid on a pizza under them, and how they
// lay it: the sauce, the cheese and the herbs only while they fall on it, not
// while the arm fetches them.
export function armsAtWork(
  onBelt: Array<Pick<OnBelt, 'steps' | 'progress'>>,
  kindOf: (step: DepositStep) => DepositKind,
): Array<{ arm: number; kind: DepositKind }> {
  const working = new Map<number, DepositKind>();
  for (const { steps, progress } of onBelt) {
    steps.forEach((step, i) => {
      if (step.armIndex === null || !(progress[i] > 0 && progress[i] < 1) || working.has(step.armIndex)) {
        return;
      }
      const kind = kindOf(step);
      if (kind === 'topping' || pouring(kind, progress[i]) !== null) {
        working.set(step.armIndex, kind);
      }
    });
  }
  return [...working].map(([arm, kind]) => ({ arm, kind }));
}

// The next pizza to come out of the dispenser (after the one dropping): the
// first to start its assembly among those still waiting.
function nextOutOfDispenser(frame: PlaybackFrame, track: Map<string, TrackPlacement>): PizzaFrame | null {
  const waiting = frame.pizzas.filter(pizza =>
    pizza.phase === 'pending' || track.get(pizza.pizza.workItemId)?.inDispenser === true);
  const start = (pizza: PizzaFrame) => pizza.assembly?.startS ?? Infinity;
  return waiting.reduce<PizzaFrame | null>((best, pizza) =>
    !best || start(pizza) < start(best) || (start(pizza) === start(best) && pizza.dispatchRank < best.dispatchRank)
      ? pizza : best, null);
}
