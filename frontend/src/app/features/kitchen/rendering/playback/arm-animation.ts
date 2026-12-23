// VIS08: the robotic arms over the belt.

import { Color, Vector3, type Group, type Object3D } from 'three';

import { smooth } from '../../../../shared/math/numeric';

import { layerOf } from '../../../../shared/pizza-visual/ingredient-visuals';
import {
  activeDeposit,
  armGesture,
  carriedPieces,
  jarHeld,
  pouring,
  sauceFlow,
  type DepositKind,
  type DepositStep,
} from '../../domain/assembly-track';
import { JAR_BIN, armRoles, isGratedTopping, type ArmRole, type StationPlan } from '../../domain/arm-stations';
import type { PizzaComponentView } from '../../domain/kitchen-schedule';
import type { PlaybackFrame } from '../../domain/plan-playback';
import type { ArmRig, AssemblyLineRig } from '../assembly-line/assembly-line-rig';
import type { PizzaModel } from '../assembly-line/pizza';
import { JAR_HEIGHT, type ArmPose, type ShakerJar } from '../assembly-line/ingredient-stations';
import { ArmEffects } from './arm-effects';

const OREGANO = new Color(0x55632a);
// How far an arm lowers its tool (fraction of the pose over the pizza) when
// it is turned round to the rack, and how much more to dip into a bin.
const PICK_LOWER = 0.3;
const PICK_DIP = 0.4;
// While it swings round, an arm raises and pulls in (most halfway round,
// where it passes its neighbour), so it sweeps a small circle: about 0.44 m
// from its base instead of 0.69 m.
const SWING_TUCK = 1.9;
// To reach further out at the same height (measured on the arm model over
// the belt): radians of shoulder and elbow per metre; the wrist turns back by
// their sum, so the tool stays pointing down.
const OUT_SHOULDER = 1.45;
const OUT_ELBOW = -2.33;
const MAX_OUT = 0.18;
// A small lowering, to measure how the tool's height follows it.
const LOWER_PROBE = 0.05;
// How far each gripper finger closes (model units).
const FINGER_TRAVEL = 0.013;
// A sauce is taken from its tank once the pizza is this far into its assembly.
const SAUCE_TAKEN_AT = 0.35;
// VIS13: an arm turning less than this (radians, all joints, in a frame) is
// standing still; it moves once it has turned MOVE_FRAMES in a row (not a
// last nudge into place), until it has stood still STILL_FRAMES.
const TURN_EPSILON = 1e-4;
const STILL_FRAMES = 3;
const MOVE_FRAMES = 2;

// A pizza on the belt, as the arms see it.
export interface OnBelt {
  s: number;
  steps: DepositStep[];
  progress: number[];
  position: Vector3;
  model: PizzaModel;
}

type Deposit = NonNullable<ReturnType<typeof activeDeposit>>;

export class ArmAnimation {
  private readonly roles: ArmRole[];
  private readonly effects = new ArmEffects();
  // Which way (sign of the base angle) each arm swings round to its bins: the
  // arm nearest the end of the belt towards the end, the others towards the
  // start, so two neighbours never swing into each other.
  private readonly swing: number[];
  // VIS13: the joint angles of each arm in the last frame, and for how many
  // frames it has stood still.
  private lastAngles: number[][] = [];
  private stillFor: number[] = [];
  private movedFor: number[] = [];
  // The arms over the pizza, down onto it, laying their ingredient and back
  // up (the sauce arm only as it pours): only the ingredient is heard then,
  // the arm only as it swings to and from its rack.
  private laying: boolean[] = [];
  private lastGrab: number[] = [];
  // The arms moving in the last pose, and the grippers that closed on their
  // pieces in a bin.
  moving: number[] = [];
  gripped: number[] = [];
  // The arms one of whose topping pieces has just landed on the pizza, and
  // the piece each one has falling.
  landed: number[] = [];
  private fallingPiece: Array<number | null> = [];

  constructor(private readonly rig: AssemblyLineRig, layer: Group) {
    this.roles = armRoles(rig.arms.length);
    layer.add(this.effects.group);
    const arms = rig.arms;
    const turning = arms.map((_, index) => this.roles[index]?.tool !== 'sauce');
    const last = turning.lastIndexOf(true);
    this.swing = arms.map((arm, index) => (index === last ? arm.endward : -arm.endward));
    this.layHoses();
  }

  // The work of an arm: its ingredient layer; a topping arm lays the slices
  // of fresh mozzarella like a topping, and shakes the herbs from its jar.
  // The cheese arm grates the Parmesan like a cheese.
  kindOf(armIndex: number | null, step: { component: PizzaComponentView; bin: number }): DepositKind {
    const layer = layerOf(step.component.typeCode);
    const role = armIndex === null ? undefined : this.roles[armIndex];
    if (role?.jar && step.bin === JAR_BIN) {
      return 'shake';
    }
    if (role?.tool === 'gripper' && layer === 'cheese') {
      return 'topping';
    }
    if (role?.tool === 'cheese' && isGratedTopping(step.component)) {
      return 'cheese';
    }
    return layer === 'dough' ? 'topping' : layer;
  }

  pose(onBelt: OnBelt[], t: number): void {
    this.effects.clear();
    this.gripped = [];
    this.landed = [];
    this.rig.arms.forEach((arm, index) => this.poseArm(arm, index, onBelt, t));
    this.layHoses();
    this.trackMovement();
  }

  // Each sauce tank empties as the pizzas of the plan take their sauce from
  // it: full at the start, low by the end of a long plan.
  showSauceLevels(frame: PlaybackFrame, plan: StationPlan): void {
    const stations = this.rig.stations;
    if (!stations) {
      return;
    }
    const total = new Map<number, number>();
    const used = new Map<number, number>();
    for (const pizza of frame.pizzas) {
      const taken = pizza.phase !== 'pending' && !(pizza.phase === 'assembling' && pizza.assemblyProgress < SAUCE_TAKEN_AT);
      for (const component of pizza.pizza.components) {
        const arm = layerOf(component.typeCode) === 'sauce' ? plan.route(component).arm : null;
        if (arm === null) {
          continue;
        }
        total.set(arm, (total.get(arm) ?? 0) + 1);
        if (taken) {
          used.set(arm, (used.get(arm) ?? 0) + 1);
        }
      }
    }
    plan.roles.forEach((role, arm) => {
      if (role.tool === 'sauce') {
        stations.setLevel(arm, 0.92 - 0.78 * ((used.get(arm) ?? 0) / Math.max(1, total.get(arm) ?? 0)));
      }
    });
  }

  reset(): void {
    this.rig.resetPose();
    this.layHoses();
    this.lastAngles = [];
    this.stillFor = [];
    this.movedFor = [];
    this.laying = [];
    this.lastGrab = [];
    this.moving = [];
    this.gripped = [];
    this.landed = [];
    this.fallingPiece = [];
  }

  private trackMovement(): void {
    this.moving = [];
    this.rig.arms.forEach((arm, index) => {
      const angles = arm.joints.flatMap(({ joint }) => [joint.rotation.x, joint.rotation.y, joint.rotation.z]);
      const last = this.lastAngles[index];
      const turned = last ? angles.reduce((sum, angle, i) => sum + Math.abs(angle - last[i]), 0) : 0;
      this.lastAngles[index] = angles;
      const still = turned <= TURN_EPSILON ? (this.stillFor[index] ?? STILL_FRAMES) + 1 : 0;
      this.stillFor[index] = still;
      const moved = still >= STILL_FRAMES || this.laying[index] ? 0 : (this.movedFor[index] ?? 0) + (still === 0 ? 1 : 0);
      this.movedFor[index] = moved;
      if (moved >= MOVE_FRAMES) {
        this.moving.push(index);
      }
    });
  }

  dispose(): void {
    this.effects.dispose();
  }

  // An arm works only on the pizza standing under it with something for it:
  // the whole gesture (raised at rest, to the rack and back, down onto the
  // pizza and up again) comes from the deposit, at the arm's own pace. With
  // nothing to do, it stays raised at rest, whatever the belt is carrying.
  private poseArm(arm: ArmRig, index: number, onBelt: OnBelt[], t: number): void {
    arm.joints.forEach(({ joint, rest }) => joint.rotation.copy(rest));
    this.laying[index] = false;
    const jar = this.rig.stations?.jarOf(index) ?? null;
    let pizza: OnBelt | null = null;
    let deposit: Deposit | null = null;
    for (const candidate of onBelt) {
      const found = activeDeposit(candidate.steps, candidate.progress, index);
      if (found) {
        pizza = candidate;
        deposit = found;
        break;
      }
    }
    const step = deposit && pizza ? pizza.steps.find(item => item.componentIndex === deposit.componentIndex) : undefined;
    const kind = step ? this.kindOf(index, step) : null;
    if (!pizza || !deposit || !kind) {
      this.grip(arm, 0);
      jar?.group.position.copy(jar.rest);
      return;
    }
    const pieces = pizza.model.pieceCount(deposit.componentIndex);
    const gesture = armGesture(kind, deposit.u, pieces || undefined);
    const bin = gesture.turn > 0 ? this.rig.stations?.binTarget(index, deposit.bin) : null;
    const turn = bin ? gesture.turn : 0;
    this.laying[index] = kind === 'sauce'
      ? pouring(kind, deposit.u) !== null
      : turn === 0 && (gesture.lower > 0 || gesture.aim > 0);
    const grab = kind === 'topping' && turn === 1 ? gesture.grip : 0;
    if (grab >= 0.5 && (this.lastGrab[index] ?? 0) < 0.5) {
      this.gripped.push(index);
    }
    this.lastGrab[index] = grab;
    // Round to the bin always the same way (see swing).
    const binYaw = bin ? this.swungRound(bin.yaw, this.swing[index]) : 0;

    // A topping arm aims at the spot of the piece it puts down; the sauce
    // arm follows the head of the sauce spiral, where its stream lands.
    const aim = gesture.aim;
    const spot = aim <= 0 ? null
      : kind === 'topping' ? this.pieceSpotOf(pizza, deposit.componentIndex, gesture.piece)
        : kind === 'sauce' ? this.sauceHeadOf(pizza, deposit.componentIndex, deposit.u)
          : null;
    const aimX = spot ? pizza.position.x + (spot.x - pizza.position.x) * aim : pizza.position.x;
    const dx = aimX - arm.position.x;
    const follow = Math.max(-0.45, Math.min(0.45, dx / 0.6)) + gesture.yaw;
    const yaw = follow * (1 - turn) + binYaw * turn;
    const lower = gesture.lower * (1 - turn)
      + turn * (PICK_LOWER + gesture.dip * PICK_DIP)
      - SWING_TUCK * Math.sin(Math.PI * turn);
    if (arm.base) {
      arm.base.rotation.y += yaw;
    }
    // Shoulder and elbow lower the tool; the wrist compensates so the tool
    // stays pointed down at the pizza.
    if (arm.shoulder) {
      arm.shoulder.rotation.x += 0.32 * lower;
    }
    if (arm.elbow) {
      arm.elbow.rotation.x += 0.22 * lower;
    }
    if (arm.wrist) {
      arm.wrist.rotation.x += -0.54 * lower + gesture.wrist * (1 - turn);
    }
    // Swung round to the rack: the tool goes right over its own bin, then
    // straight down into it (and back up), wherever the bin is on the rack.
    const rackTip = this.roles[index]?.tool === 'cheese' ? arm.hopperTip : arm.gripTip;
    const points = bin && rackTip ? this.rig.stations?.binPoints(index, deposit.bin) : null;
    if (points && rackTip) {
      const above = this.rig.line.worldToLocal(points.above.clone());
      const inside = this.rig.line.worldToLocal(points.inside.clone());
      this.reachTo(arm, rackTip, above.lerp(inside, gesture.dip), smooth((turn - 0.45) / 0.55));
    }
    // The tool right over its spot: the nozzle over the point being painted,
    // the gripper over the spot of its piece (turning the base, reaching out
    // or in).
    const tip = kind === 'sauce' ? arm.nozzleTip : kind === 'topping' ? arm.gripTip : null;
    if (spot && tip) {
      this.bringOver(arm, tip, spot, aim * (1 - turn));
    }
    this.grip(arm, gesture.grip);
    this.showHeld(index, arm, deposit, kind, pieces, pizza, jar, t);
  }

  // Where a topping piece goes; between two spots while the gripper hops
  // from one to the next (piece fractional).
  private pieceSpotOf(pizza: OnBelt, componentIndex: number, piece: number): Vector3 | null {
    const from = this.spotOf(pizza, componentIndex, Math.floor(piece));
    const v = piece - Math.floor(piece);
    if (!from || v <= 0) {
      return from;
    }
    const to = this.spotOf(pizza, componentIndex, Math.floor(piece) + 1);
    return to ? from.lerp(to, v) : from;
  }

  // Moves the tool so that `tip` is right above `target` (line coordinates);
  // `weight` (0..1) eases it in and out as the arm comes and goes.
  private bringOver(arm: ArmRig, tip: Object3D, target: Vector3, weight: number): void {
    for (let pass = 0; pass < 3; pass++) {
      if (!this.moveAcross(arm, tip, target, weight)) {
        return;
      }
    }
  }

  // Brings `tip` to `target` (line coordinates), height included: the arm
  // turns its base, reaches out or in, and lowers or raises the tool, which
  // stays pointing down. `weight` (0..1) blends from where the pose put the
  // tip to the target, so the arm eases onto it.
  private reachTo(arm: ArmRig, tip: Object3D, target: Vector3, weight: number): void {
    if (weight <= 0) {
      return;
    }
    const goal = this.tipAt(arm, tip).lerp(target, weight);
    for (let pass = 0; pass < 4; pass++) {
      this.moveAcross(arm, tip, goal, 1);
      // How the tip's height follows the lowering here (it is not linear).
      const before = this.tipAt(arm, tip).z;
      this.lowerBy(arm, LOWER_PROBE);
      const after = this.tipAt(arm, tip).z;
      const slope = (after - before) / LOWER_PROBE;
      if (Math.abs(slope) > 1e-4) {
        this.lowerBy(arm, Math.max(-0.5, Math.min(0.5, (goal.z - after) / slope)));
      }
    }
    this.moveAcross(arm, tip, goal, 1);
  }

  private tipAt(arm: ArmRig, tip: Object3D): Vector3 {
    arm.root.updateWorldMatrix(true, true);
    return this.rig.line.worldToLocal(tip.getWorldPosition(new Vector3()));
  }

  // Shoulder and elbow lower the tool; the wrist turns back by their sum so
  // the tool keeps pointing down.
  private lowerBy(arm: ArmRig, amount: number): void {
    if (arm.shoulder) {
      arm.shoulder.rotation.x += 0.32 * amount;
    }
    if (arm.elbow) {
      arm.elbow.rotation.x += 0.22 * amount;
    }
    if (arm.wrist) {
      arm.wrist.rotation.x -= 0.54 * amount;
    }
  }

  // One correction of the tip across (turning the base) and out or in
  // (reaching); false once it is there.
  private moveAcross(arm: ArmRig, tip: Object3D, target: Vector3, weight: number): boolean {
    const at = this.tipAt(arm, tip);
    const fromBase = at.clone().sub(arm.position).setZ(0);
    const radius = fromBase.length();
    if (radius < 1e-3) {
      return false;
    }
    const error = target.clone().sub(at).setZ(0);
    if (error.length() < 0.002) {
      return false;
    }
    const outward = fromBase.clone().divideScalar(radius);
    // Across: turn the base (counter-clockwise for a positive angle).
    const across = weight * (outward.x * error.y - outward.y * error.x) / radius;
    if (arm.base) {
      arm.base.rotation.y += across;
    }
    const out = weight * Math.max(-MAX_OUT, Math.min(MAX_OUT, error.dot(outward)));
    if (arm.shoulder) {
      arm.shoulder.rotation.x += OUT_SHOULDER * out;
    }
    if (arm.elbow) {
      arm.elbow.rotation.x += OUT_ELBOW * out;
    }
    if (arm.wrist) {
      arm.wrist.rotation.x -= (OUT_SHOULDER + OUT_ELBOW) * out;
    }
    return true;
  }

  // The bin's angle, taken the long way round if needed so the arm swings
  // round on its own side (sign).
  private swungRound(yaw: number, sign: number): number {
    if (sign > 0 && yaw < 0) {
      return yaw + 2 * Math.PI;
    }
    if (sign < 0 && yaw > 0) {
      return yaw - 2 * Math.PI;
    }
    return yaw;
  }

  // Where the sauce of a component is landing at progress u of its deposit
  // (line coordinates).
  private sauceHeadOf(pizza: OnBelt, componentIndex: number, u: number): Vector3 | null {
    pizza.model.group.updateWorldMatrix(true, false);
    const head = pizza.model.sauceHead(componentIndex, sauceFlow(u), new Vector3());
    return head ? this.rig.line.worldToLocal(head) : null;
  }

  // Where piece k of a component ends up on this pizza (line coordinates).
  private spotOf(pizza: OnBelt, componentIndex: number, k: number): Vector3 | null {
    pizza.model.group.updateWorldMatrix(true, false);
    const spot = pizza.model.pieceSpot(componentIndex, k, new Vector3());
    return spot ? this.rig.line.worldToLocal(spot) : null;
  }

  // What the arm holds or lets fall this frame: a handful of toppings, the
  // grated cheese, the shaker jar and its herbs.
  private showHeld(index: number, arm: ArmRig, deposit: Deposit | null, kind: DepositKind | null, pieces: number,
    pizza: OnBelt, jar: ShakerJar | null, t: number): void {
    const floorZ = pizza.position.z + 0.022;
    const stations = this.rig.stations;
    const tipOf = (node: Object3D | null) => {
      if (!node) {
        return null;
      }
      arm.root.updateWorldMatrix(true, true);
      return this.rig.line.worldToLocal(node.getWorldPosition(new Vector3()));
    };
    if (jar) {
      const tip = deposit && kind === 'shake' && jarHeld(deposit.u) ? tipOf(arm.gripTip) : null;
      if (tip) {
        jar.group.parent?.worldToLocal(this.rig.line.localToWorld(jar.group.position.copy(tip)));
      } else {
        jar.group.position.copy(jar.rest);
      }
    }
    if (!deposit || !kind || !stations) {
      return;
    }
    if (kind === 'topping') {
      const carried = carriedPieces(deposit.u, pieces || undefined);
      // A piece lands as its fall ends.
      const falling = carried?.falling?.piece ?? null;
      if ((this.fallingPiece[index] ?? null) !== null && this.fallingPiece[index] !== falling) {
        this.landed.push(index);
      }
      this.fallingPiece[index] = falling;
      const taken = carried ? stations.binPieces(index, deposit.bin) : null;
      const tip = carried && taken ? tipOf(arm.gripTip) : null;
      if (carried && taken && tip) {
        const falling = carried.falling
          ? { fall: carried.falling.fall, landAt: this.spotOf(pizza, deposit.componentIndex, carried.falling.piece) }
          : null;
        this.effects.showCarried(index, { ...taken, held: carried.held, falling, tip, floorZ, trip: carried.trip });
      }
      return;
    }
    if (kind === 'sauce') {
      const flow = pouring(kind, deposit.u);
      const colour = stations.sauceColour(index);
      const source = arm.nozzleTip ? tipOf(arm.nozzleTip) : null;
      const head = this.sauceHeadOf(pizza, deposit.componentIndex, deposit.u);
      // Straight down from the nozzle onto the sauce.
      const lands = source && head ? source.clone().setZ(head.z) : null;
      if (flow !== null && colour && source && lands) {
        this.effects.showSauce(index, { colour, source, lands, flow });
      }
      return;
    }
    if (pouring(kind, deposit.u) === null) {
      return;
    }
    if (kind === 'cheese') {
      const colour = stations.binColour(index, deposit.bin);
      const source = tipOf(arm.hopperTip);
      if (colour && source) {
        this.effects.showPour(index, { kind: 'cheese', colour, source, floorZ, spread: 0.05 }, t);
      }
    } else if (kind === 'shake' && jar) {
      const tip = tipOf(arm.gripTip);
      if (tip) {
        const source = tip.setZ(tip.z - JAR_HEIGHT - 0.02);
        this.effects.showPour(index, {
          kind: 'herbs', colour: jar.herbs.color.clone().lerp(OREGANO, 0.4), source, floorZ, spread: 0.028,
        }, t);
      }
    }
  }

  // 0 open .. 1 closed (only the topping arms show the gripper).
  private grip(arm: ArmRig, amount: number): void {
    arm.fingers.forEach(({ node, restX }) => {
      node.position.x = restX - Math.sign(restX) * FINGER_TRAVEL * amount;
    });
  }

  // Lays each sauce hose from its tank to the nozzle, along the arm.
  private layHoses(): void {
    const stations = this.rig.stations;
    if (!stations) {
      return;
    }
    const poses: ArmPose[] = this.rig.arms.map(arm => {
      arm.root.updateWorldMatrix(true, true);
      return {
        port: arm.hosePort?.getWorldPosition(new Vector3()) ?? null,
        elbow: arm.elbow?.getWorldPosition(new Vector3()) ?? null,
      };
    });
    stations.updateHoses(poses);
  }
}
