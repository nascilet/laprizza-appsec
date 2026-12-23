// VIS08: the parts of the assembly line that move, with the places the
// animation needs (in line coordinates), taken from the line built by VIS03.

import { Box3, Euler, Group, Light, Mesh, MeshStandardMaterial, Object3D, Vector3 } from 'three';

import { warnMissingAsset } from '../asset-fallbacks';
import type { AssemblyLine, AssemblyLineOven, OvenSlot } from './assembly-line';
import {
  ARM_TOOL_PARTS,
  DISPENSER_CRUST,
  DISPENSER_DROP,
  OVEN_PARTS,
  ROBOT_JOINTS,
  SHOWCASE_PIZZAS,
  ovenFireNodes,
} from './glb-parts';
import type { IngredientStations } from './ingredient-stations';
import type { OvenLoader } from './oven-loader';

export interface ArmRig {
  root: Object3D;
  joints: Array<{ joint: Object3D; rest: Euler }>;
  base: Object3D | null;
  shoulder: Object3D | null;
  elbow: Object3D | null;
  wrist: Object3D | null;
  // Position of the arm along the track (0 platform .. 1 end of the belt).
  trackS: number;
  // Arm position in line coordinates.
  position: Vector3;
  // The gripper fingers (topping arms) and where the sauce hose connects.
  fingers: Array<{ node: Object3D; restX: number }>;
  hosePort: Object3D | null;
  // Between the gripper pads (what it holds is there), and under the cheese
  // hopper (where the cheese falls from); they move with the tool.
  gripTip: Object3D | null;
  hopperTip: Object3D | null;
  // The tip of the sauce nozzle, where the sauce comes out.
  nozzleTip: Object3D | null;
  // +1 when turning the base by a positive angle swings the arm towards the
  // end of the belt, -1 when it swings it towards the start.
  endward: number;
}

// How far off the axis of an oven's belt a slot may be and still count as on
// the belt (metres): the front slots of the oven model are a few centimetres
// off it; those behind it are much further.
const ON_BELT_TOLERANCE = 0.2;

export interface OvenRig {
  root: Object3D;
  index: number;
  slots: OvenSlot[];
  // Top of the oven, for its label.
  top: Vector3;
  // Centre of the oven in world coordinates (the fire burns against its wall).
  worldCentre: Vector3;
  // Where the wood fires burn, and their light (both from the oven model).
  fires: Object3D[];
  fireLight: Light | null;
  // In front of the entry and exit mouths, at hearth height; the top of the stone ramp from the
  // exit mouth down to the bench (exit is its foot); where a baked pizza is put on the exit table,
  // and the direction along that table (line coordinates).
  entry: Vector3;
  exit: Vector3;
  exitTop: Vector3;
  exitSpot: Vector3;
  exitAlong: Vector3;
  // The exit belt (null on an oven model without one): where it starts inside the oven (it runs from
  // there to exitTop and down the ramp to exit), and its wire mesh, whose texture slides by
  // uvPerMetre for each metre it runs.
  belt: OvenBelt | null;
}

export interface OvenBelt {
  start: Vector3;
  material: MeshStandardMaterial;
  uvPerMetre: number;
}

export interface DispenserRig {
  // The crust waiting at the bottom of the glass tube.
  crust: { node: Object3D; restY: number } | null;
  // Where a crust starts falling (line coordinates): the outlet under the
  // cabinet; it falls straight down onto the belt.
  dropFrom: Vector3;
  // Inner radius of the glass tube (line units): the crusts wait inside it.
  tubeRadius: number;
}

// Points of the line are 0.2 m in from the ends of the belt.
const BELT_MARGIN = 0.2;

const local = (line: Object3D, object: Object3D, point = new Vector3()) =>
  line.worldToLocal(object.localToWorld(point.clone()));

function boundsIn(line: Object3D, object: Object3D): Box3 {
  line.updateMatrixWorld(true);
  return new Box3().setFromObject(object).applyMatrix4(line.matrixWorld.clone().invert());
}

export class AssemblyLineRig {
  private constructor(
    readonly line: Group,
    readonly trackStart: Vector3,
    readonly trackEnd: Vector3,
    readonly arms: ArmRig[],
    readonly ovens: OvenRig[],
    readonly dispenser: DispenserRig,
    readonly beltMaterial: MeshStandardMaterial | null,
    readonly beltLength: number,
    // The arm between the ovens that loads the ones beside the belt.
    readonly loader: OvenLoader | null,
    readonly showcase: Object3D | null,
    readonly stations: IngredientStations | null,
  ) {}

  get trackLength(): number {
    return this.trackStart.distanceTo(this.trackEnd);
  }

  trackPoint(s: number, target = new Vector3()): Vector3 {
    return target.copy(this.trackStart).lerp(this.trackEnd, s);
  }

  // Null when the line has no conveyor: nothing to animate on.
  static discover(assembly: AssemblyLine): AssemblyLineRig | null {
    const line = assembly.group;
    line.updateMatrixWorld(true);
    const belt = line.getObjectByName('conveyor-rubber-surface');
    if (!(belt instanceof Mesh)) {
      return null;
    }

    // The belt runs from under the dispenser towards the oven; the dough lies
    // on top of it.
    const beltBox = boundsIn(line, belt);
    const beltCentre = beltBox.getCenter(new Vector3());
    const axis = beltBox.max.x - beltBox.min.x >= beltBox.max.y - beltBox.min.y ? 'x' : 'y';
    const forwards = local(line, assembly.dispenser.root)[axis] <= beltCentre[axis];
    const start = beltCentre.clone().setZ(beltBox.max.z);
    const end = start.clone();
    start[axis] = forwards ? beltBox.min[axis] + BELT_MARGIN : beltBox.max[axis] - BELT_MARGIN;
    end[axis] = forwards ? beltBox.max[axis] - BELT_MARGIN : beltBox.min[axis] + BELT_MARGIN;

    const dispenser = AssemblyLineRig.dispenserRig(line, assembly, start);
    // The dough lands right under the outlet (the belt starts a little
    // behind it).
    const direction = end.clone().sub(start).normalize();
    const t = dispenser.dropFrom.clone().sub(start).dot(direction);
    start.addScaledVector(direction, Math.max(-BELT_MARGIN, Math.min(t, start.distanceTo(end) - BELT_MARGIN)));

    return new AssemblyLineRig(
      line, start, end,
      AssemblyLineRig.findArms(line, start, end),
      assembly.ovens.flatMap(oven => AssemblyLineRig.ovenRig(line, oven) ?? []),
      dispenser,
      belt.material instanceof MeshStandardMaterial ? belt.material : null,
      Math.max(beltBox.max.x - beltBox.min.x, beltBox.max.y - beltBox.min.y),
      assembly.loader,
      line.getObjectByName(SHOWCASE_PIZZAS) ?? null,
      assembly.stations,
    );
  }

  private static findArms(line: Group, start: Vector3, end: Vector3): ArmRig[] {
    const arms: ArmRig[] = [];
    const direction = end.clone().sub(start);
    const lengthSq = direction.lengthSq() || 1;
    for (let index = 1; ; index++) {
      const root = line.getObjectByName(`robot-arm-${index}`);
      if (!root) {
        break;
      }
      const position = local(line, root);
      // Turning the base by a positive angle swings the tool towards the arm's
      // own +X: which way is that along the belt?
      line.updateMatrixWorld(true);
      const side = line.worldToLocal(root.localToWorld(new Vector3(1, 0, 0))).sub(position);
      const endward = side.dot(direction) < 0 ? -1 : 1;
      arms.push(AssemblyLineRig.armRig(root, position, position.clone().sub(start).dot(direction) / lengthSq, endward));
    }
    return arms.sort((a, b) => a.trackS - b.trackS);
  }

  private static armRig(root: Object3D, position: Vector3, trackS: number, endward: number): ArmRig {
    const find = (name: string) => root.getObjectByName(name) ?? null;
    // A marker on the tool joint at a point of the tool (null without them).
    const tool = find(ARM_TOOL_PARTS.tool);
    const marker = (name: string, points: Array<Object3D | null>): Object3D | null => {
      const found = points.filter((point): point is Object3D => point !== null);
      if (!tool || found.length === 0) {
        return null;
      }
      root.updateWorldMatrix(true, true);
      const at = found.reduce((sum, point) => sum.add(point.getWorldPosition(new Vector3())), new Vector3())
        .divideScalar(found.length);
      const node = tool.getObjectByName(name) ?? new Object3D();
      node.name = name;
      tool.add(node);
      node.position.copy(tool.worldToLocal(at));
      return node;
    };
    const [base, shoulder, elbow, wrist] = [ROBOT_JOINTS.base, ROBOT_JOINTS.shoulder, ROBOT_JOINTS.elbow, ROBOT_JOINTS.wrist]
      .map(find);
    return {
      root,
      joints: [base, shoulder, elbow, wrist]
        .filter((joint): joint is Object3D => joint !== null)
        .map(joint => ({ joint, rest: joint.rotation.clone() })),
      base,
      shoulder,
      elbow,
      wrist,
      trackS,
      position,
      fingers: ARM_TOOL_PARTS.fingers
        .map(find)
        .filter((node): node is Object3D => node !== null)
        .map(node => ({ node, restX: node.position.x })),
      hosePort: find(ARM_TOOL_PARTS.hosePort),
      gripTip: marker('tool-grip-tip', ARM_TOOL_PARTS.pads.map(find)),
      hopperTip: marker('tool-hopper-tip', [find(ARM_TOOL_PARTS.hopperGrid)]),
      nozzleTip: AssemblyLineRig.lowestPoint(root, find(ARM_TOOL_PARTS.nozzle), find(ARM_TOOL_PARTS.tool), 'tool-nozzle-tip'),
      endward,
    };
  }

  // A marker on the tool at the bottom of a part (the nozzle points down in the
  // rest pose): it moves with the tool.
  private static lowestPoint(root: Object3D, part: Object3D | null, tool: Object3D | null, name: string): Object3D | null {
    if (!part || !tool) {
      return null;
    }
    root.updateWorldMatrix(true, true);
    const bounds = new Box3().setFromObject(part);
    const at = bounds.getCenter(new Vector3()).setZ(bounds.min.z);
    const node = tool.getObjectByName(name) ?? new Object3D();
    node.name = name;
    tool.add(node);
    node.position.copy(tool.worldToLocal(at));
    return node;
  }

  // Null (the oven is left out of the animation) when its model lacks the
  // mouths the pizzas go in and out by.
  private static ovenRig(line: Group, { root, index, slots }: AssemblyLineOven): OvenRig | null {
    const point = (name: string) => {
      const node = root.getObjectByName(name);
      if (!node) {
        warnMissingAsset(`${root.name}/${name}`, 'oven left out of the animation');
      }
      return node ? local(line, node) : null;
    };
    const [entry, exit, exitTop, exitSpot] = [OVEN_PARTS.entry, OVEN_PARTS.exit, OVEN_PARTS.exitTop, OVEN_PARTS.exitSpot]
      .map(point);
    if (!entry || !exit || !exitTop || !exitSpot) {
      return null;
    }
    const box = boundsIn(line, root);
    const out = exitSpot.clone().sub(exit).setZ(0);
    const beltStart = root.getObjectByName(OVEN_PARTS.beltStart);
    const belt = beltStart ? AssemblyLineRig.ovenBelt(root, local(line, beltStart), exitTop, exit) : null;
    return {
      root,
      index,
      slots: belt ? AssemblyLineRig.onBeltAxis(slots, belt.start, exitTop) : slots,
      top: new Vector3((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, box.max.z),
      worldCentre: new Box3().setFromObject(root).getCenter(new Vector3()),
      fires: ovenFireNodes(root),
      fireLight: (root.getObjectByName('oven-fire-light') as Light | undefined) ?? null,
      entry,
      exit,
      exitTop,
      exitSpot,
      exitAlong: new Vector3(-out.y, out.x, 0).normalize(),
      belt,
    };
  }

  // The slots the oven's belt crosses (the front ones) are put on the axis of
  // the belt, so a pizza baking there sits in the middle of the belt, not off
  // to one side of it; the slots behind the belt keep their place.
  private static onBeltAxis(slots: OvenSlot[], start: Vector3, top: Vector3): OvenSlot[] {
    const along = top.clone().sub(start).setZ(0);
    const length = along.length();
    if (length < 1e-6) {
      return slots;
    }
    along.divideScalar(length);
    return slots.map(slot => {
      const offset = slot.position.clone().sub(start).setZ(0);
      const t = offset.dot(along);
      const across = offset.clone().addScaledVector(along, -t);
      if (across.length() > ON_BELT_TOLERANCE) {
        return slot;
      }
      const position = slot.position.clone().sub(across);
      return { ...slot, position };
    });
  }

  // The ovens are copies of one model: each gets its own belt material, so
  // that each belt runs on its own.
  private static ovenBelt(root: Object3D, start: Vector3, top: Vector3, end: Vector3): OvenBelt | null {
    const mesh = root.getObjectByName(OVEN_PARTS.belt);
    if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial) || !mesh.material.map) {
      return null;
    }
    const material = mesh.material.clone();
    material.map = mesh.material.map.clone();
    mesh.material = material;
    const uv = mesh.geometry.getAttribute('uv');
    let low = Infinity;
    let high = -Infinity;
    for (let index = 0; uv && index < uv.count; index++) {
      low = Math.min(low, uv.getX(index));
      high = Math.max(high, uv.getX(index));
    }
    const length = start.distanceTo(top) + top.distanceTo(end);
    return high > low && length > 0 ? { start, material, uvPerMetre: (high - low) / length } : null;
  }

  private static dispenserRig(line: Group, assembly: AssemblyLine, platformTop: Vector3): DispenserRig {
    const root = assembly.dispenser.root;
    const crust = root.getObjectByName(DISPENSER_CRUST);
    const drop = root.getObjectByName(DISPENSER_DROP);
    const dropFrom = drop ? local(line, drop) : platformTop.clone().setZ(platformTop.z + 0.25);
    dropFrom.z = Math.max(dropFrom.z, platformTop.z + 0.08);
    // The model's own disc only marks where a crust waits: the crusts shown
    // there are those of the plan, the next one to come out, at its size.
    if (crust) {
      crust.visible = false;
    }
    return {
      crust: crust ? { node: crust, restY: crust.position.y } : null,
      dropFrom,
      tubeRadius: assembly.dispenser.tubeRadius,
    };
  }

  resetPose(): void {
    this.loader?.reachTo(this.loader.restPoint);
    for (const arm of this.arms) {
      arm.joints.forEach(({ joint, rest }) => joint.rotation.copy(rest));
      arm.fingers.forEach(({ node, restX }) => {
        node.position.x = restX;
      });
    }
    const crust = this.dispenser.crust;
    if (crust) {
      crust.node.position.y = crust.restY;
      crust.node.visible = false;
    }
  }
}
