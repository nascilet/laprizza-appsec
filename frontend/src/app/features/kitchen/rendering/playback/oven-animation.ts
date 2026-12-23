// VIS08: a pizza going into its oven slot, baking, and coming out on the
// oven's belt, through the exit mouth and down the stone ramp to the end of
// the belt; and the loading arm that carries the pizzas for an oven beside
// the belt.

import { Vector3 } from 'three';

import { clamp01, smooth } from '../../../../shared/math/numeric';
import { IN_LINE } from '../../domain/oven-feed';
import type { PizzaFrame } from '../../domain/plan-playback';
import type { OvenSlot } from '../assembly-line/assembly-line';
import type { AssemblyLineRig, OvenRig } from '../assembly-line/assembly-line-rig';
import type { PizzaModel } from '../assembly-line/pizza';
import { slideBelt } from './belt-surface';
import { pathLength, pointAlong } from './path';

// A pizza slides from the end of the belt through the entry mouth onto its slot (or the loading arm
// brings it to the mouth of an oven beside the belt), and out through the exit mouth onto the
// table, flat on the belt and the hearth, at this speed (m/s of simulated time).
const SLIDE_SPEED = 0.9;
const LOAD_SHARE = 0.3;
// The loading arm: how long it takes at most, the share of it spent taking
// the pizza, then swinging it round to the mouth, and how high it lifts it.
const LOADER_S = 8;
const PICK_END = 0.25;
const SWING_END = 0.75;
const LIFT = 0.15;
// A baked pizza stops this far past the end of the exit belt (its back edge),
// and the table it stops on reaches this far beyond the belt.
const CLEAR_GAP = 0.02;
const EXIT_TABLE_REACH = 1.2;

export interface OvenTarget {
  oven: OvenRig;
  slot: OvenSlot;
}

export interface ExitingPizza {
  model: PizzaModel;
  frame: PizzaFrame;
  target: OvenTarget;
}

interface ExitPath {
  points: Vector3[];
  // Along the path: to the end of the belt, and to where the pizza gets on it.
  total: number;
  beltFrom: number;
  onBelt: boolean;
}

export class OvenAnimation {
  // The pizza the loading arm is handling this frame, and how far.
  private loading: { u: number; pizza: Vector3; mouth: Vector3 } | null = null;
  // The ovens whose belt carries a pizza this frame: in to its slot, or out.
  private readonly running = new Set<OvenRig>();
  // The ovens with a pizza baking in a slot this frame.
  private readonly baking = new Set<OvenRig>();
  private readonly tilt = new Vector3();

  constructor(private readonly rig: AssemblyLineRig) {}

  // Whether the loading arm is carrying a pizza this frame.
  get loaderBusy(): boolean {
    return this.loading !== null;
  }

  // The ovens whose belt runs this frame (for its sound).
  get runningBelts(): number[] {
    return [...this.running].map(oven => oven.index);
  }

  get bakingOvens(): number[] {
    return [...this.baking].map(oven => oven.index);
  }

  beginFrame(): void {
    this.loading = null;
    this.running.clear();
    this.baking.clear();
  }

  // The exit belts run only while they carry a pizza out, at its speed, for
  // the simulated seconds since the last frame.
  runBelts(seconds: number): void {
    if (seconds <= 0) {
      return;
    }
    for (const oven of this.running) {
      slideBelt(oven.belt!.material, seconds * SLIDE_SPEED * oven.belt!.uvPerMetre);
    }
  }

  // Takes the pizza from the end of the belt into its slot: straight on, sliding, into the oven the
  // belt runs into; carried by the loading arm into an oven beside the belt.
  placeInOven(model: PizzaModel, frame: PizzaFrame, { oven, slot }: OvenTarget, lastSlide: number | null)
    : { beltTravel: number; slide: number | null } {
    const cooking = frame.cooking!;
    const position = model.group.position;
    const duration = cooking.endS - cooking.startS;
    const elapsed = frame.cookingProgress * duration;
    // It shrinks to fit the slot once inside the oven.
    const fit = Math.min(1, (slot.radius * 0.98) / model.radius);

    if (this.loadedByArm(oven)) {
      const time = Math.min(LOADER_S, duration * LOAD_SHARE);
      const u = time > 0 ? clamp01(elapsed / time) : 1;
      const inside = this.carry(oven, slot.position, u, position);
      model.group.scale.setScalar(1 + (fit - 1) * inside);
      if (u >= 1) {
        this.baking.add(oven);
      }
      if (u < 1 && (!this.loading || u < this.loading.u)) {
        this.loading = { u, pizza: position.clone(), mouth: oven.entry.clone() };
      }
      return { beltTravel: 0, slide: null };
    }

    const points = [this.rig.trackEnd.clone(), oven.entry.clone(), slot.position.clone()];
    const length = pathLength(points);
    const onBelt = points[0].distanceTo(points[1]);
    const time = Math.min(length / SLIDE_SPEED, duration * LOAD_SHARE);
    const distance = time > 0 ? Math.min(1, elapsed / time) * length : length;
    pointAlong(points, distance, position);
    const inside = length > onBelt ? clamp01((distance - onBelt) / (length - onBelt)) : 1;
    model.group.scale.setScalar(1 + (fit - 1) * inside);
    // Past the mouth, the oven's own belt carries it to its slot.
    if (oven.belt && inside > 0 && inside < 1) {
      this.running.add(oven);
    }
    if (inside >= 1) {
      this.baking.add(oven);
    }

    // The belt carries it up to the mouth.
    const beltTravel = lastSlide === null ? 0 : Math.max(0, Math.min(distance, onBelt) - Math.min(lastSlide, onBelt));
    return { beltTravel, slide: distance };
  }

  // Takes the baked pizzas out on their oven's belt, through the exit mouth
  // and down the stone ramp, until the whole pizza is off the belt: it stops
  // on the table just past the end of the belt. A pizza baked off the belt is
  // first slid onto it, across the hearth. A pizza coming out behind another
  // one still there pushes it along the table instead of running into it.
  placeOnExitTables(exits: ExitingPizza[]): void {
    const byOven = new Map<OvenRig, ExitingPizza[]>();
    for (const exit of exits) {
      byOven.set(exit.target.oven, [...(byOven.get(exit.target.oven) ?? []), exit]);
    }
    for (const list of byOven.values()) {
      // The last one out first: each one ahead is kept clear of the one behind.
      const paths = list
        .map(exit => ({ exit, path: this.exitPath(exit.target) }))
        .sort((a, b) => a.exit.frame.readyForS - b.exit.frame.readyForS);
      let behind: { past: number; radius: number } | null = null;
      for (const { exit, path } of paths) {
        const clear = exit.model.radius + CLEAR_GAP;
        let past = Math.min(clear, exit.frame.readyForS * SLIDE_SPEED - path.total);
        if (behind) {
          past = Math.max(past, behind.past + behind.radius + exit.model.radius + CLEAR_GAP);
        }
        past = Math.min(past, EXIT_TABLE_REACH - exit.model.radius);
        this.placeOnExitTable(exit, path, past);
        behind = { past, radius: exit.model.radius };
      }
    }
  }

  private exitPath({ oven, slot }: OvenTarget): ExitPath {
    const onBelt = oven.belt ? this.ontoBelt(oven.belt.start, oven.exitTop, slot.position) : null;
    // Past the end of the belt the path goes on, flat, over the table.
    const out = oven.exit.clone().sub(oven.exitTop).setZ(0).normalize();
    const table = oven.exit.clone().addScaledVector(out, EXIT_TABLE_REACH);
    const points = [slot.position.clone(), ...(onBelt ? [onBelt] : []), oven.exitTop.clone(), oven.exit.clone(), table];
    const total = pathLength(points.slice(0, -1));
    return { points, total, beltFrom: onBelt ? slot.position.distanceTo(onBelt) : 0, onBelt: onBelt !== null };
  }

  // `past`: how far beyond the end of the belt the centre of the pizza is
  // (negative while it is still inside or on the ramp).
  private placeOnExitTable({ model, target: { oven, slot } }: ExitingPizza, path: ExitPath, past: number): void {
    const group = model.group;
    const { points, total, beltFrom } = path;
    const distance = Math.max(0, total + past);
    pointAlong(points, distance, group.position);

    // The belt runs while it carries the pizza, until the pizza is off it.
    if (path.onBelt && distance >= beltFrom && past < model.radius) {
      this.running.add(oven);
    }

    const fit = Math.min(1, (slot.radius * 0.98) / model.radius);
    const inside = Math.max(1e-6, total - oven.exitTop.distanceTo(oven.exit));
    group.scale.setScalar(fit + (1 - fit) * clamp01(distance / inside));

    // Tilted with the ramp on the way down.
    const ramp = oven.exitTop.distanceTo(oven.exit);
    if (distance > inside && distance <= inside + ramp) {
      const along = oven.exit.clone().sub(oven.exitTop).setZ(0).normalize();
      const pitch = Math.atan2(oven.exitTop.z - oven.exit.z,
        Math.hypot(oven.exit.x - oven.exitTop.x, oven.exit.y - oven.exitTop.y));
      group.quaternion.setFromAxisAngle(this.tilt.set(-along.y, along.x, 0), pitch);
    }
  }

  // The point of the belt's line (from its start to the top of the ramp)
  // nearest the pizza's slot: where the pizza gets onto it.
  private ontoBelt(start: Vector3, top: Vector3, slot: Vector3): Vector3 {
    const along = top.clone().sub(start);
    const length = along.lengthSq();
    const t = length > 0 ? clamp01(slot.clone().sub(start).dot(along) / length) : 0;
    return start.clone().addScaledVector(along, t);
  }

  // The loading arm slides its peel under the pizza at the end of the belt,
  // carries it round to the oven mouth, lets it slide in and goes back.
  poseLoader(): void {
    const loader = this.rig.loader;
    if (!loader) {
      return;
    }
    const rest = loader.restPoint;
    if (!this.loading) {
      loader.reachTo(rest);
      return;
    }
    const { u, pizza, mouth } = this.loading;
    if (u <= PICK_END) {
      loader.reachTo(rest.lerp(pizza, smooth(u / PICK_END)));
    } else if (u <= SWING_END) {
      loader.reachTo(pizza);
    } else {
      loader.reachTo(mouth.clone().lerp(rest, smooth((u - SWING_END) / (1 - SWING_END))));
    }
  }

  // An oven whose mouth is not at the end of the belt, when there is an arm
  // to load it.
  private loadedByArm(oven: OvenRig): boolean {
    if (!this.rig.loader) {
      return false;
    }
    const along = this.rig.trackEnd.clone().sub(this.rig.trackStart).setZ(0).normalize();
    const relative = oven.entry.clone().sub(this.rig.trackEnd).setZ(0);
    return Math.abs(relative.x * -along.y + relative.y * along.x) > IN_LINE;
  }

  // Where the loading arm has the pizza at u (0..1) of its loading: it takes
  // it off the end of the belt, swings it round to the oven mouth and lets it
  // slide onto the hearth. Returns how far into the oven it is (0..1).
  private carry(oven: OvenRig, slot: Vector3, u: number, target: Vector3): number {
    const base = this.rig.loader!.group.position;
    const pick = this.rig.trackEnd;
    const mouth = oven.entry;
    if (u <= PICK_END) {
      target.copy(pick);
      return 0;
    }
    if (u <= SWING_END) {
      const v = smooth((u - PICK_END) / (SWING_END - PICK_END));
      const from = Math.atan2(pick.y - base.y, pick.x - base.x);
      let turn = Math.atan2(mouth.y - base.y, mouth.x - base.x) - from;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      const radius = Math.hypot(pick.x - base.x, pick.y - base.y) * (1 - v)
        + Math.hypot(mouth.x - base.x, mouth.y - base.y) * v;
      const angle = from + turn * v;
      target.set(base.x + Math.cos(angle) * radius, base.y + Math.sin(angle) * radius,
        pick.z + (mouth.z - pick.z) * v + LIFT * Math.sin(Math.PI * v));
      return 0;
    }
    const w = (u - SWING_END) / (1 - SWING_END);
    const points = [mouth.clone(), slot.clone()];
    pointAlong(points, w * pathLength(points), target);
    return w;
  }
}
