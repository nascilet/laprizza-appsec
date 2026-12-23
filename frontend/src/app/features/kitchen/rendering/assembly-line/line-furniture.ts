// VIS03/VIS08: the procedural furniture of the assembly line: the long
// counter, the conveyor belt, the dough feed pipe, the oven chimneys and the
// bench the ovens stand on.

import {
  Box3,
  BoxGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  Vector3,
} from 'three';

import type { KitchenPlacement } from '../../models/kitchen-config.model';
import { buildTable } from '../equipment/table.builder';
import { enableShadows } from '../shadows';
import { oliveOilBottle } from '../layout/pizzeria-props';
import { cloneWithTiling, type AssemblyPbrPalette } from './assembly-pbr-materials';
import { firewoodPile } from './firewood';
import { OVEN_PARTS } from './glb-parts';

const CONVEYOR_FRAME_THICKNESS = 0.055;
const CONVEYOR_BELT_THICKNESS = 0.025;
export const CONVEYOR_SURFACE_HEIGHT = CONVEYOR_FRAME_THICKNESS + CONVEYOR_BELT_THICKNESS;
// How far the oven bench goes on behind the exit mouths.
const EXIT_TABLE = 1.2;

// Every box of the line is this unit box, scaled to its size (one geometry
// for all of them; the UVs of a scaled box are those of a box of that size).
const UNIT_BOX = new BoxGeometry(1, 1, 1);

interface BoxSpec {
  size: [number, number, number];
  at: [number, number, number];
}

function createBox(name: string, { size, at }: BoxSpec, material: MeshStandardMaterial): Mesh {
  const mesh = new Mesh(UNIT_BOX, material);
  mesh.name = name;
  mesh.scale.set(...size);
  mesh.position.set(...at);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// Many boxes of one material in a single draw call.
function createBoxes(name: string, boxes: BoxSpec[], material: MeshStandardMaterial): InstancedMesh {
  const mesh = new InstancedMesh(UNIT_BOX, material, boxes.length);
  mesh.name = name;
  const matrix = new Matrix4();
  const identity = new Quaternion();
  boxes.forEach(({ size, at }, index) => {
    mesh.setMatrixAt(index, matrix.compose(new Vector3(...at), identity, new Vector3(...size)));
  });
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// Polished steel without texture, for the counters, pipes and loader arm.
export function brightSteel(source: MeshStandardMaterial): MeshStandardMaterial {
  const material = source.clone();
  material.map = null;
  material.roughnessMap = null;
  material.normalMap = null;
  material.color.set(0xd7dbdf);
  material.metalness = 0.62;
  material.roughness = 0.28;
  return material;
}

// The frame of the conveyor: x along the belt, y across it.
export class ConveyorFrame {
  readonly angle: number;
  private readonly lineFromBelt: Matrix4;
  private readonly beltFromLine: Matrix4;

  constructor({ position, rotation }: KitchenPlacement) {
    this.angle = rotation.z;
    this.lineFromBelt = new Matrix4().makeRotationZ(this.angle).setPosition(position.x, position.y, 0);
    this.beltFromLine = this.lineFromBelt.clone().invert();
  }

  toLocal(point: Vector3): Vector3 {
    return point.clone().applyMatrix4(this.beltFromLine);
  }

  toLine(x: number, y: number, z: number): Vector3 {
    return new Vector3(x, y, z).applyMatrix4(this.lineFromBelt);
  }
}

// The long counter under the line: stainless modules with vented doors.
export function createUnifiedCounter(steel: MeshStandardMaterial, seams: MeshStandardMaterial,
  length: number, depth: number, height: number): Group {
  const counter = new Group();
  counter.name = 'assembly-main-counter';

  const topThickness = 0.055;
  const legHeight = 0.16;
  const legThickness = 0.045;
  const cabinetHeight = height - topThickness - legHeight;
  const modules = Math.max(2, Math.round(length / 1.9));
  const moduleWidth = length / modules;
  const moduleDepth = depth * 0.9;
  const frontY = -moduleDepth / 2;
  const cabinetZ = legHeight + cabinetHeight / 2;
  const panelWidth = moduleWidth / 2;

  const body: BoxSpec[] = [{ size: [length, depth, topThickness], at: [0, 0, height - topThickness / 2] }];
  const trim: BoxSpec[] = [];
  for (let m = 0; m < modules; m++) {
    const moduleX = -length / 2 + moduleWidth * (m + 0.5);
    body.push({ size: [moduleWidth, moduleDepth, cabinetHeight], at: [moduleX, 0, cabinetZ] });
    for (let p = 0; p < 2; p++) {
      const panelX = moduleX - moduleWidth / 4 + p * panelWidth;
      body.push({ size: [panelWidth - 0.02, 0.01, cabinetHeight - 0.05], at: [panelX, frontY - 0.005, cabinetZ] });
      for (let s = 0; s < 5; s++) {
        trim.push({ size: [panelWidth * 0.42, 0.006, 0.012], at: [panelX, frontY - 0.012, legHeight + 0.08 + s * 0.026] });
      }
    }
    trim.push({ size: [0.008, 0.006, cabinetHeight - 0.05], at: [moduleX, frontY - 0.008, cabinetZ] });
    if (m > 0) {
      trim.push({ size: [0.014, 0.006, cabinetHeight], at: [moduleX - moduleWidth / 2, frontY - 0.008, cabinetZ] });
    }
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        body.push({
          size: [legThickness, legThickness, legHeight],
          at: [moduleX + sx * (moduleWidth / 2 - legThickness), sy * (moduleDepth / 2 - legThickness), legHeight / 2],
        });
      }
    }
  }

  counter.add(createBoxes('counter-body', body, steel), createBoxes('counter-trim', trim, seams));
  return counter;
}

export function createDoughFeedPipe(steel: MeshStandardMaterial, height: number, radius: number): Group {
  const pipe = new Group();
  pipe.name = 'dough-feed-pipe';
  const ring = (r: number, h: number, z: number) => {
    const mesh = new Mesh(new CylinderGeometry(r, r, h, 32), steel);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.z = z;
    mesh.castShadow = true;
    return mesh;
  };
  pipe.add(ring(radius, height, height / 2), ring(radius * 1.35, 0.06, 0.04), ring(radius * 1.7, 0.04, height - 0.02));
  return pipe;
}

// The chimney of the oven model goes on up to the ceiling with the same
// pipe (radius and material), from wherever the oven stands.
export function createChimneyExtension(line: Group, oven: Object3D, ceiling: number): Group | null {
  const shaft = oven.getObjectByName(OVEN_PARTS.chimney);
  if (!(shaft instanceof Mesh)) {
    return null;
  }
  line.updateMatrixWorld(true);
  const bounds = new Box3().setFromObject(shaft).applyMatrix4(line.matrixWorld.clone().invert());
  const radius = Math.min(bounds.max.x - bounds.min.x, bounds.max.y - bounds.min.y) / 2;
  const length = ceiling - bounds.max.z;
  if (length <= 0.02 || radius <= 0) {
    return null;
  }

  const stack = new Group();
  stack.name = `${oven.name}-chimney-stack`;
  const centre = bounds.getCenter(new Vector3());
  stack.position.set(centre.x, centre.y, bounds.max.z - 0.005);
  const pipe = new Mesh(new CylinderGeometry(radius, radius, length + 0.005, 48), shaft.material);
  pipe.rotation.x = Math.PI / 2;
  pipe.position.z = (length + 0.005) / 2;
  pipe.castShadow = true;
  stack.add(pipe);
  return stack;
}

// A belt on its stainless frame.
export function createConveyor(palette: AssemblyPbrPalette, length: number, width: number): Group {
  const conveyor = new Group();
  conveyor.name = 'conveyor-belt';

  const frameZ = CONVEYOR_FRAME_THICKNESS / 2;
  const railWidth = 0.025;
  const railHeight = 0.035;
  const rails = cloneWithTiling(palette.stainless, length * 0.6, 0.6);
  const trim = cloneWithTiling(palette.darkMetal, length * 0.6, 0.4);

  conveyor.add(
    createBox('conveyor-stainless-frame', { size: [length, width, CONVEYOR_FRAME_THICKNESS], at: [0, 0, frameZ] },
      cloneWithTiling(palette.stainless, length * 0.5, width * 0.65)),
    createBox('conveyor-rubber-surface', {
      size: [length - 0.06, width - 0.08, CONVEYOR_BELT_THICKNESS],
      at: [0, 0, CONVEYOR_FRAME_THICKNESS + CONVEYOR_BELT_THICKNESS / 2],
    }, cloneWithTiling(palette.rubber, length * 1.6, width * 2.2)),
  );
  for (const side of [-1, 1]) {
    conveyor.add(
      createBox(`conveyor-low-rail-${side}`, {
        size: [length, railWidth, railHeight],
        at: [0, side * (width / 2 - railWidth / 2), CONVEYOR_SURFACE_HEIGHT + railHeight / 2],
      }, rails),
      createBox(`conveyor-side-trim-${side}`, { size: [length, 0.018, 0.018], at: [0, side * (width / 2 - 0.02), frameZ] },
        trim),
    );
  }
  return conveyor;
}

// One bench for all the ovens, side by side with a gap between them, with
// firewood underneath, that goes on behind their exit mouths as the table
// where the baked pizzas slide out.
export function addOvenBench(line: Group, ovens: Object3D[], frame: ConveyorFrame, palette: AssemblyPbrPalette): void {
  if (ovens.length === 0) {
    return;
  }
  line.updateMatrixWorld(true);
  const inBelt = (object: Object3D) => frame.toLocal(line.worldToLocal(object.getWorldPosition(new Vector3())));
  const low = new Vector3(Infinity, Infinity, Infinity);
  const high = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const oven of ovens) {
    const box = new Box3().setFromObject(oven);
    for (const x of [box.min.x, box.max.x]) {
      for (const y of [box.min.y, box.max.y]) {
        const point = frame.toLocal(line.worldToLocal(new Vector3(x, y, box.min.z)));
        low.min(point);
        high.max(point);
      }
    }
  }
  // Behind the exit mouths the same bench goes on for EXIT_TABLE, where the
  // baked pizzas slide out: one table, no joint.
  const exits = ovens
    .map(oven => oven.getObjectByName(OVEN_PARTS.exit))
    .filter((exit): exit is Object3D => exit !== undefined)
    .map(inBelt);
  const end = Math.max(high.x, ...exits.map(exit => exit.x + EXIT_TABLE));
  const length = end - low.x;
  const width = high.y - low.y + 0.1;
  const bench = buildTable({
    id: 'oven-bench', name: 'Oven bench', type: 'table', category: 'kitchen',
    position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 },
    dimensions: { width: length, depth: width, height: low.z }, model: { type: 'procedural' },
  });
  // The same brushed stainless as the dough table.
  const stainless = cloneWithTiling(palette.stainless, length * 1.5, width * 1.5);
  bench.traverse(object => {
    if (object instanceof Mesh) {
      object.material = stainless;
    }
  });
  enableShadows(bench);
  const centre = (low.x + end) / 2;
  const middle = (low.y + high.y) / 2;
  bench.position.copy(frame.toLine(centre, middle, 0));
  bench.rotation.z = frame.angle;

  // Split firewood on the shelf under each oven, neatly stacked.
  const shelf = low.z * 0.35 * 1.06;
  const logs = new Group();
  logs.name = 'oven-bench-firewood';
  ovens.forEach((oven, index) => {
    const at = frame.toLocal(line.worldToLocal(new Box3().setFromObject(oven).getCenter(new Vector3())));
    const pile = firewoodPile(1.0, Math.min(1.5, width / ovens.length - 0.15), low.z * 0.88 - shelf - 0.04, index + 1);
    pile.position.set(at.x - centre, at.y - middle, shelf);
    logs.add(pile);
  });
  bench.add(logs);

  // A bottle of olive oil in the middle of the exit table, to finish the
  // pizzas: between the lanes of the ovens, or beside the only one.
  const bottle = oliveOilBottle();
  const exitEnd = exits.length > 0 ? Math.max(...exits.map(exit => exit.x)) : high.x;
  const lanes = exits.map(exit => exit.y).sort((a, b) => a - b);
  const laneGap = lanes.length > 1 ? (lanes[0] + lanes[lanes.length - 1]) / 2 : (lanes[0] ?? middle) + 0.32;
  bottle.position.set((exitEnd + end) / 2 - centre, laneGap - middle, low.z);
  bench.add(bottle);
  line.add(bench);
}
