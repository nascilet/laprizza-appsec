// VIS08: where each pizza is along the assembly line, and what the dispenser and the robotic arms
// are doing for it.

import { clamp01, smooth as ease } from '../../../shared/math/numeric';
import { layerOf } from '../../../shared/pizza-visual/ingredient-visuals';
import type { StationPlan } from './arm-stations';
import type { PizzaComponentView } from './kitchen-schedule';
import type { PizzaFrame } from './plan-playback';

// A crust falls from the dispenser in DROP_S simulated seconds (a fall of a few decimetres takes
// about 0.3 s; a little longer reads better on screen), never more than DROP_SHARE of its assembly.
export const DROP_S = 0.45;
export const DROP_SHARE = 0.12;

// Part of this pizza's assembly spent dropping its crust.
export function dropShare(frame: PizzaFrame): number {
  const duration = frame.assembly ? frame.assembly.endS - frame.assembly.startS : 0;
  return duration > 0 ? Math.min(DROP_SHARE, DROP_S / duration) : DROP_SHARE;
}

export interface TrackPlacement {
  workItemId: string;
  // 0 (platform) .. 1 (end of the belt).
  s: number;
  // The crust is still inside the dispenser (the platform is not free yet).
  inDispenser: boolean;
  // 0..1 while the crust is falling onto the platform, otherwise null.
  drop: number | null;
}

// positionOf: where a pizza wants to be for the part p (0..1) of its
// assembly after the drop (by default it advances evenly; the animator makes
// it stop under each arm it needs, see trackState).
export function trackPlacements(
  frames: PizzaFrame[],
  gap: number,
  positionOf: (frame: PizzaFrame, p: number) => number = (_, p) => p,
): TrackPlacement[] {
  const onLine = frames
    .filter(frame => frame.phase === 'assembling' || frame.phase === 'staged')
    .map(frame => {
      const p = frame.phase === 'staged' ? 1 : frame.assemblyProgress;
      const share = dropShare(frame);
      return {
        frame,
        desired: p <= share ? 0 : positionOf(frame, (p - share) / (1 - share)),
        drop: frame.phase === 'assembling' && p < share ? p / share : null,
      };
    })
    // The pizza further along goes first; the dispatch order breaks ties.
    .sort((a, b) => b.desired - a.desired || a.frame.dispatchRank - b.frame.dispatchRank);

  const placements: TrackPlacement[] = [];
  let limit = Infinity;

  for (const { frame, desired, drop } of onLine) {
    const s = Math.min(desired, limit);
    const inDispenser = s < 0 || (drop !== null && s < desired);
    placements.push({
      workItemId: frame.pizza.workItemId,
      s: Math.max(0, s),
      inDispenser,
      drop: inDispenser ? null : drop,
    });
    if (!inDispenser) {
      limit = s - gap;
    }
  }

  return placements;
}

// Which station deposits each component: the dispenser gives the crust and each arm the ingredients
// its station holds (arm-stations.ts): the sauce arms their sauce, the cheese arm the cheese, the
// topping arms the toppings.
export interface DepositStep {
  componentIndex: number;
  component: PizzaComponentView;
  // null: the dispenser (dough).
  armIndex: number | null;
  // Bin of the arm's station the ingredient is taken from.
  bin: number;
}

export function depositSteps(components: PizzaComponentView[], plan: StationPlan): DepositStep[] {
  const order = { dough: 0, sauce: 1, cheese: 2, topping: 3 } as const;
  return components
    .map((component, componentIndex) => ({ component, componentIndex, layer: layerOf(component.typeCode) }))
    .sort((a, b) => order[a.layer] - order[b.layer] || a.componentIndex - b.componentIndex)
    .map(({ component, componentIndex }) => {
      const { arm, bin } = plan.route(component);
      return { componentIndex, component, armIndex: arm, bin };
    });
}

// The belt stops a pizza under each arm that has something for it, long enough for the arm to put
// its ingredients on at its own natural pace (ARM_PACE), and carries it on to the next one. The
// plan gives the whole assembly (the Sprint 3 rule, assembly-times.ts); the belt takes the time
// the arms do not need (travelFor), so the step times of the specification never speed an arm up
// or slow it down.
export interface Stop {
  arm: number;
  // Track position of the arm.
  s: number;
  // Seconds the arm works on this pizza, at its natural pace.
  weight: number;
}

export interface TrackState {
  s: number;
  // Index of the stop the pizza is standing at, or -1 while it moves.
  stop: number;
  // 0..1 how far the work at that stop is.
  u: number;
  // Stops already done.
  done: number;
}

// How long an arm takes to put one component on (simulated seconds).
export type StepSeconds = (step: DepositStep) => number;

export function stopsFor(steps: DepositStep[], armS: number[], secondsOf: StepSeconds): Stop[] {
  const weights = new Map<number, number>();
  steps.forEach(step => {
    if (step.armIndex !== null && armS[step.armIndex] !== undefined) {
      weights.set(step.armIndex, (weights.get(step.armIndex) ?? 0) + secondsOf(step));
    }
  });
  return [...weights.entries()]
    .map(([arm, weight]) => ({ arm, s: clamp01(armS[arm]), weight }))
    .sort((a, b) => a.s - b.s || a.arm - b.arm);
}

// The belt always keeps at least this share of the assembly for carrying the pizza.
export const MIN_TRAVEL_SHARE = 0.3;

// Seconds the belt spends moving a pizza whose assembly (after the drop) lasts `seconds`: what the
// arms leave. When the arms would need more than the plan allows, the belt keeps its minimum
// share and trackState shortens every stop in the same proportion: the arms then all go a little
// faster together, never one gesture faster than another.
export function travelFor(seconds: number, stops: Stop[]): number {
  const standing = stops.reduce((sum, stop) => sum + stop.weight, 0);
  if (!(seconds > 0)) {
    return standing > 0 ? standing * MIN_TRAVEL_SHARE / (1 - MIN_TRAVEL_SHARE) : 1;
  }
  return Math.max(standing * MIN_TRAVEL_SHARE / (1 - MIN_TRAVEL_SHARE), seconds - standing);
}

export function trackState(stops: Stop[], p: number, travelSeconds: number): TrackState {
  const t = clamp01(p);
  if (stops.length === 0) {
    return { s: ease(t), stop: -1, u: 0, done: 0 };
  }
  const standing = stops.reduce((sum, stop) => sum + stop.weight, 0);
  const total = travelSeconds + standing;
  let elapsed = 0;
  let from = 0;
  for (let index = 0; index <= stops.length; index++) {
    const to = index < stops.length ? stops[index].s : 1;
    // Moving from the previous stop (or the platform) to this one.
    const travel = (travelSeconds / total) * (to - from);
    if (t < elapsed + travel) {
      // The crust lands on a belt already moving: it leaves the platform at
      // speed (clearing it for the next crust) and slows down into each stop.
      const v = (t - elapsed) / travel;
      return { s: from + (to - from) * (index === 0 ? easeOut(v) : ease(v)), stop: -1, u: 0, done: index };
    }
    elapsed += travel;
    if (index === stops.length) {
      break;
    }
    // Standing under the arm.
    const dwell = stops[index].weight / total;
    if (t < elapsed + dwell) {
      return { s: to, stop: index, u: (t - elapsed) / dwell, done: index };
    }
    elapsed += dwell;
    from = to;
  }
  return { s: 1, stop: -1, u: 0, done: stops.length };
}

// How far (0..1) each deposit step is done for a pizza in this track state.
// An arm puts its ingredients on one after the other while the pizza stands
// under it. Without arms, the ingredients appear along the belt.
export function depositProgress(steps: DepositStep[], stops: Stop[], state: TrackState, secondsOf: StepSeconds): number[] {
  const result: number[] = steps.map(step => (step.armIndex === null ? 1 : 0));
  stops.forEach((stop, index) => {
    const mine = steps.map((step, stepIndex) => ({ step, stepIndex })).filter(({ step }) => step.armIndex === stop.arm);
    const total = mine.reduce((sum, { step }) => sum + secondsOf(step), 0);
    let before = 0;
    mine.forEach(({ step, stepIndex }) => {
      const seconds = secondsOf(step);
      if (index < state.done) {
        result[stepIndex] = 1;
      } else if (index === state.stop) {
        result[stepIndex] = seconds > 0 ? clamp01((state.u * total - before) / seconds) : 1;
      }
      before += seconds;
    });
  });

  const loose = steps.map((step, index) => ({ step, index })).filter(({ step }) => step.armIndex === null
    && layerOf(step.component.typeCode) !== 'dough');
  loose.forEach(({ index }, order) => {
    result[index] = clamp01(state.s * (loose.length + 1) - order);
  });

  return result;
}

// How an arm moves while it deposits one component, at progress u (0..1) of that deposit. Every
// value is absolute: all zero is the arm's raised rest pose over the belt.
export interface ArmGesture {
  yaw: number;
  // 0..1: how much the arm aims its tool at a spot of the pizza (the piece
  // it puts on, the head of the sauce) instead of the middle of the pizza.
  aim: number;
  // The piece it aims at (fractional while it hops from one spot to the next).
  piece: number;
  // Down towards the pizza: 0 raised (rest), 1 the tool just over the pizza.
  lower: number;
  wrist: number;
  // 0 over the belt .. 1 swung round to its rack.
  turn: number;
  // Down into a bin of the rack (0..1).
  dip: number;
  grip: number;
}

export const TOPPING_DABS = 5;
// The gripper takes up to this many pieces of a topping on each trip to its
// bin and puts them down one by one, each on its own spot.
export const GRIPPER_PIECES = 3;
const NO_GESTURE: ArmGesture = { yaw: 0, aim: 0, piece: 0, lower: 0, wrist: 0, turn: 0, dip: 0, grip: 0 };

// The natural pace of the arms (simulated seconds): every arm moves at it,
// whatever the step times of the specification (see travelFor).
export const ARM_PACE = {
  // Swing between the belt and the rack, raised.
  turn: 0.4,
  // Down into a bin, or back up out of it.
  dip: 0.25,
  // Close on the pieces, the cheese or the jar; open on the jar.
  grab: 0.15,
  // From raised down over the pizza, or back up.
  lower: 0.25,
  // Open on one piece over its spot.
  release: 0.12,
  // From one spot of the pizza to the next.
  hop: 0.2,
  // Grating the cheese over the pizza, shaking the herbs.
  grate: 2,
  shake: 1.8,
  // Pouring the sauce: a base, and more for each dough unit (a bigger crust).
  sauceBase: 3.5,
  saucePerUnit: 1,
} as const;
// Turn to the rack, dip, close, come up and swing back over the belt.
const FETCH_S = 2 * ARM_PACE.turn + 2 * ARM_PACE.dip + ARM_PACE.grab;
// Tool heights over the pizza (see ArmGesture.lower).
const PLACE_LOWER = 1.2;
const HOP_LIFT = 0.18;
const GRATE_LOWER = 0.7;
const SHAKE_LOWER = 0.8;

// What an arm is doing: its ingredient layer, or `shake` for the herb shaker.
export type DepositKind = 'sauce' | 'cheese' | 'topping' | 'shake';

// The trips of the gripper for a topping: up to GRIPPER_PIECES each, shared out evenly.
export function toppingTrips(pieces: number): number {
  return Math.max(1, Math.ceil(Math.max(1, Math.round(pieces)) / GRIPPER_PIECES));
}

function tripPieces(pieces: number): number[] {
  const total = Math.max(1, Math.round(pieces));
  const trips = toppingTrips(total);
  return Array.from({ length: trips }, (_, i) => Math.floor(((i + 1) * total) / trips) - Math.floor((i * total) / trips));
}

function tripSeconds(count: number): number {
  return FETCH_S + 2 * ARM_PACE.lower + count * ARM_PACE.release + (count - 1) * ARM_PACE.hop;
}

const CHEESE_S = FETCH_S + 2 * ARM_PACE.lower + ARM_PACE.grate;
const SHAKE_S = 2 * FETCH_S + 2 * ARM_PACE.lower + ARM_PACE.shake;

// How long an arm takes, at its natural pace, to put one component on.
export function depositSeconds(kind: DepositKind, pieces = TOPPING_DABS, doughUnits = 1): number {
  switch (kind) {
    case 'sauce':
      return ARM_PACE.sauceBase + ARM_PACE.saucePerUnit * Math.max(1, doughUnits);
    case 'cheese':
      return CHEESE_S;
    case 'shake':
      return SHAKE_S;
    default:
      return tripPieces(pieces).reduce((sum, count) => sum + tripSeconds(count), 0);
  }
}

// The sauce nozzle comes down over the pizza (SAUCE_SETTLE of the deposit at
// each end) and pours in between.
const SAUCE_SETTLE = 0.12;
const SAUCE_FLOW = { from: SAUCE_SETTLE * 0.6, to: 1 - SAUCE_SETTLE * 0.6 } as const;

// How much of the sauce is on (0..1) at progress u of its deposit: it is
// poured between the nozzle settling over the pizza and leaving it.
export function sauceFlow(u: number): number {
  return clamp01((u - SAUCE_FLOW.from) / (SAUCE_FLOW.to - SAUCE_FLOW.from));
}

// Where a topping deposit is at progress u: which trip, how many seconds
// into it, how many pieces it carries and the index of its first piece.
function tripAt(u: number, pieces: number): { trip: number; at: number; count: number; first: number } {
  const counts = tripPieces(pieces);
  let left = clamp01(u) * counts.reduce((sum, count) => sum + tripSeconds(count), 0);
  let first = 0;
  for (let trip = 0; trip < counts.length; trip++) {
    const seconds = tripSeconds(counts[trip]);
    if (left < seconds || trip === counts.length - 1) {
      return { trip, at: Math.min(left, seconds), count: counts[trip], first };
    }
    left -= seconds;
    first += counts[trip];
  }
  return { trip: 0, at: 0, count: counts[0], first: 0 };
}

// Within the placing part of a trip (after the fetch): seconds at which the
// arm is down over the first spot, and at which piece j has been let go.
function releasedBy(at: number, count: number): number {
  const t = at - FETCH_S - ARM_PACE.lower;
  if (t < 0) {
    return 0;
  }
  const each = ARM_PACE.release + ARM_PACE.hop;
  const done = Math.floor((t + ARM_PACE.hop) / each);
  return Math.min(count, done);
}

// The piece a topping arm is fetching or putting on at progress u.
export function toppingPiece(u: number, pieces: number): number {
  const { first, at, count } = tripAt(u, pieces);
  return first + Math.min(count - 1, releasedBy(at, count));
}

// The fetch part of every trip to the rack: turn round raised, dip into the
// bin, close, come up, swing back over the belt raised.
function fetchGesture(at: number): ArmGesture {
  const { turn, dip, grab } = ARM_PACE;
  if (at < turn) {
    return { ...NO_GESTURE, turn: ease(at / turn) };
  }
  if (at < turn + dip) {
    return { ...NO_GESTURE, turn: 1, dip: ease((at - turn) / dip) };
  }
  if (at < turn + dip + grab) {
    return { ...NO_GESTURE, turn: 1, dip: 1, grip: ease((at - turn - dip) / grab) };
  }
  if (at < turn + 2 * dip + grab) {
    return { ...NO_GESTURE, turn: 1, dip: 1 - ease((at - turn - dip - grab) / dip), grip: 1 };
  }
  const v = ease((at - turn - 2 * dip - grab) / turn);
  return { ...NO_GESTURE, turn: 1 - v, grip: 1, aim: v };
}

// How much of a component is on the pizza at progress u of its deposit: the
// sauce as it is poured, the cheese as it is grated, the toppings one piece
// at a time as each one lands, the herbs while the jar is shaken.
export function depositShown(kind: DepositKind, u: number, pieces = TOPPING_DABS): number {
  if (u >= 1) {
    return 1;
  }
  if (kind === 'sauce') {
    return sauceFlow(u);
  }
  if (kind === 'cheese' || kind === 'shake') {
    return pouring(kind, u) ?? (u * depositSeconds(kind) > FETCH_S + ARM_PACE.lower ? 1 : 0);
  }
  const total = Math.max(1, Math.round(pieces));
  const { first, at, count } = tripAt(u, pieces);
  return clamp01((first + releasedBy(at, count)) / total);
}

// The pieces of a topping arm at progress u: how many are still in the
// gripper, and the one falling onto its spot (null when none); null when
// the gripper is empty.
export function carriedPieces(u: number, pieces = TOPPING_DABS)
  : { held: number; falling: { piece: number; fall: number } | null; trip: number } | null {
  if (!(u > 0 && u < 1)) {
    return null;
  }
  const { trip, at, count, first } = tripAt(u, pieces);
  const { turn, dip, grab, lower, release, hop } = ARM_PACE;
  if (at < turn + dip + grab * 0.5) {
    return null;
  }
  const released = releasedBy(at, count);
  const t = at - FETCH_S - lower;
  const each = release + hop;
  // Piece j falls while the gripper opens on it.
  const j = t >= 0 ? Math.floor(t / each) : -1;
  const inRelease = j >= 0 && j < count && t - j * each < release;
  const falling = inRelease ? { piece: first + j, fall: (t - j * each) / release } : null;
  const held = count - released - (falling ? 1 : 0);
  return held > 0 || falling ? { held: Math.max(0, held), falling, trip } : null;
}

// The shaker jar is in the gripper (not in its holder).
export function jarHeld(u: number): boolean {
  const at = clamp01(u) * SHAKE_S;
  const { turn, dip, grab } = ARM_PACE;
  return at > turn + dip + grab && at < SHAKE_S - turn - dip;
}

// While a deposit pours (cheese from the hopper, herbs from the shaker,
// sauce from the nozzle), 0..1 of the pouring; null otherwise.
export function pouring(kind: DepositKind, u: number): number | null {
  if (kind === 'sauce') {
    return u > SAUCE_FLOW.from && u < SAUCE_FLOW.to ? (u - SAUCE_FLOW.from) / (SAUCE_FLOW.to - SAUCE_FLOW.from) : null;
  }
  if (kind === 'topping') {
    return null;
  }
  const length = kind === 'cheese' ? ARM_PACE.grate : ARM_PACE.shake;
  const from = FETCH_S + ARM_PACE.lower;
  const at = clamp01(u) * depositSeconds(kind) - from;
  return at > 0 && at < length ? at / length : null;
}

// Every gesture starts and ends in the raised rest pose (all zero), and each
// phase starts where the one before it ends, so the arm never jumps: not
// between phases, nor between two deposits, nor between two pizzas. A topping
// or cheese arm turns round to its rack raised, dips into the bin behind it,
// comes up, swings back over the pizza and only then lowers onto it.
export function armGesture(kind: DepositKind, u: number, pieces = TOPPING_DABS): ArmGesture {
  if (!(u > 0 && u < 1)) {
    return NO_GESTURE;
  }
  if (kind === 'sauce') {
    // The nozzle follows the head of the sauce spiral (see the animator):
    // it comes down over the pizza, follows the sauce as it is poured and goes.
    const settle = envelope(u, SAUCE_SETTLE);
    return { ...NO_GESTURE, aim: settle, lower: 1.1 * settle };
  }
  if (kind === 'shake') {
    return shakeGesture(u * SHAKE_S);
  }
  if (kind === 'cheese') {
    const at = u * CHEESE_S;
    if (at < FETCH_S) {
      return { ...fetchGesture(at), aim: 0 };
    }
    const { lower, grate } = ARM_PACE;
    const q = at - FETCH_S;
    if (q < lower) {
      return { ...NO_GESTURE, grip: 1, lower: GRATE_LOWER * ease(q / lower) };
    }
    if (q < lower + grate) {
      // Sweeping over the pizza and shaking the wrist as it grates.
      const g = (q - lower) / grate;
      const settle = envelope(g, 0.1);
      return {
        ...NO_GESTURE,
        grip: 1,
        lower: GRATE_LOWER,
        yaw: Math.sin(2 * Math.PI * 2 * g) * 0.13 * settle,
        wrist: Math.sin(2 * Math.PI * 14 * g) * 0.12 * settle,
      };
    }
    const v = ease((q - lower - grate) / lower);
    return { ...NO_GESTURE, grip: 1 - v, lower: GRATE_LOWER * (1 - v) };
  }

  // Toppings: each trip takes up to GRIPPER_PIECES pieces and puts each one
  // on its own spot: down over the first spot, open on it, hop to the next.
  const { at, count, first } = tripAt(u, pieces);
  if (at < FETCH_S) {
    return { ...fetchGesture(at), piece: first };
  }
  const { lower, release, hop } = ARM_PACE;
  const t = at - FETCH_S;
  const last = first + count - 1;
  if (t < lower) {
    return { ...NO_GESTURE, grip: 1, aim: 1, piece: first, lower: PLACE_LOWER * ease(t / lower) };
  }
  const placing = t - lower;
  const each = release + hop;
  const spanned = count * release + (count - 1) * hop;
  if (placing < spanned) {
    const j = Math.min(count - 1, Math.floor(placing / each));
    const into = placing - j * each;
    // The gripper opens a little on each piece; fully on the last.
    const held = (n: number) => (n >= count ? 0 : 1 - 0.5 * (n / count));
    if (into < release) {
      const v = ease(into / release);
      return { ...NO_GESTURE, aim: 1, piece: first + j, lower: PLACE_LOWER, grip: held(j) + (held(j + 1) - held(j)) * v };
    }
    const v = ease((into - release) / hop);
    return {
      ...NO_GESTURE,
      aim: 1,
      piece: first + j + v,
      lower: PLACE_LOWER - HOP_LIFT * Math.sin(Math.PI * v),
      grip: held(j + 1),
    };
  }
  const v = ease((placing - spanned) / lower);
  return { ...NO_GESTURE, aim: 1 - v, piece: last, lower: PLACE_LOWER * (1 - v) };
}

// Starts at full speed and eases into the end.
function easeOut(v: number): number {
  const x = clamp01(v);
  return 1 - (1 - x) * (1 - x);
}

// 0 at both ends of 0..1, 1 in between, eased over `edge` at each end.
function envelope(u: number, edge: number): number {
  return ease(Math.min(u, 1 - u) / edge);
}

// The herb shaker: take the jar from its holder, bring it over the pizza,
// shake it up and down, put it back.
function shakeGesture(at: number): ArmGesture {
  if (at < FETCH_S) {
    return { ...fetchGesture(at), aim: 0 };
  }
  const { lower, shake, turn, dip, grab } = ARM_PACE;
  let q = at - FETCH_S;
  if (q < lower) {
    return { ...NO_GESTURE, grip: 1, lower: SHAKE_LOWER * ease(q / lower) };
  }
  q -= lower;
  if (q < shake) {
    // Short sharp shakes up and down, moving across the pizza.
    const g = q / shake;
    const sharp = Math.abs(Math.sin(Math.PI * 9 * g));
    return { ...NO_GESTURE, grip: 1, yaw: Math.sin(2 * Math.PI * g) * 0.16, lower: SHAKE_LOWER - 0.12 * sharp };
  }
  q -= shake;
  if (q < lower) {
    return { ...NO_GESTURE, grip: 1, lower: SHAKE_LOWER * (1 - ease(q / lower)) };
  }
  q -= lower;
  // Back to the holder, down, open on the jar, up and back over the belt.
  if (q < turn) {
    return { ...NO_GESTURE, grip: 1, turn: ease(q / turn) };
  }
  q -= turn;
  if (q < dip) {
    return { ...NO_GESTURE, grip: 1, turn: 1, dip: ease(q / dip) };
  }
  q -= dip;
  if (q < grab) {
    return { ...NO_GESTURE, turn: 1, dip: 1, grip: 1 - ease(q / grab) };
  }
  q -= grab;
  if (q < dip) {
    return { ...NO_GESTURE, turn: 1, dip: 1 - ease(q / dip) };
  }
  q -= dip;
  return { ...NO_GESTURE, turn: 1 - ease(q / turn) };
}

// The step an arm is depositing for a pizza now, and how far it is.
export function activeDeposit(steps: DepositStep[], progress: number[], armIndex: number)
  : { layer: 'sauce' | 'cheese' | 'topping'; u: number; componentIndex: number; bin: number } | null {
  for (let index = 0; index < steps.length; index++) {
    const step = steps[index];
    const u = progress[index] ?? 0;
    if (step.armIndex === armIndex && u > 0 && u < 1) {
      const layer = layerOf(step.component.typeCode);
      return layer === 'dough' ? null : { layer, u, componentIndex: step.componentIndex, bin: step.bin };
    }
  }
  return null;
}
