// VIS08: the ingredient stations right behind the robotic arms.

import {
  BoxGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  RepeatWrapping,
  SRGBColorSpace,
  TorusGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';

import { canvas2d } from '../canvas-2d';
import {
  houseSauce,
  JAR_BIN,
  STATION_BINS,
  stockedStations,
  type ArmRole,
  type StationPlan,
} from '../../domain/arm-stations';
import type { PizzaComponentView } from '../../domain/kitchen-schedule';
import type { KitchenPlacement } from '../../models/kitchen-config.model';
import { hashOf, visualOf } from '../../../../shared/pizza-visual/ingredient-visuals';
import { photoTexture } from './ingredient-photo-texture';

// The rack: its shelf and how deep it is behind the arm.
export const SHELF_Z = 0.17;
const RACK_FRONT = 0.47;
const RACK_BACK = 0.77;
const PAN_HEIGHT = 0.09;
const TANK_RADIUS = 0.1;
const TANK_HEIGHT = 0.38;
// The sight window: from/to (share of the tank height) and its width (rad).
const WINDOW_BOTTOM = 0.08;
const WINDOW_TOP = 0.86;
const WINDOW_ARC = 0.85;
const HOSE_RADIUS = 0.011;
const PIECES_PER_BIN = 46;
const SHREDS_PER_BIN = 420;
// The oregano shaker jar (it hangs lid down) and the ring that holds it.
export const JAR_RADIUS = 0.038;
export const JAR_HEIGHT = 0.12;
const HOLDER_Z = SHELF_Z + 0.1;
// How high over a pan's rim the tool comes before it goes in, and how far
// below the rim it reaches (down among the pieces).
const BIN_CLEARANCE = 0.1;
const BIN_DIP = 0.045;

// Where the bins of each kind of station are (lateral, depth), and their size.
const GRIPPER_BINS = [-0.24, -0.08, 0.08, 0.24].flatMap(lat => [[lat, 0.52], [lat, 0.62], [lat, 0.72]] as Array<[number, number]>)
  .sort((a, b) => a[1] - b[1] || a[0] - b[0]);
const CHEESE_BINS: Array<[number, number]> = [[-0.2, 0.62], [0, 0.62], [0.2, 0.62]];
const GRIPPER_PAN: [number, number] = [0.145, 0.09];
const CHEESE_PAN: [number, number] = [0.17, 0.25];

interface Bin {
  // In the arm's frame.
  position: Vector3;
  // Pieces cut from the photo of the ingredient (toppings), or shreds of
  // grated cheese, heaped in the pan.
  pieces: InstancedMesh;
  shreds: InstancedMesh | null;
  // Each bin has its own materials (its own ingredient).
  pieceMaterial: MeshStandardMaterial;
  shredMaterial: MeshStandardMaterial | null;
  // The size of one piece (metres).
  pieceSize: number;
}

export interface ShakerJar {
  // In the stations group (line coordinates); `rest` is where it hangs in
  // its holder, lid down.
  group: Group;
  rest: Vector3;
  herbs: MeshStandardMaterial;
}

interface Tank {
  // The sauce inside, seen through the sight window; its top is the level.
  sauce: Mesh;
  sauceMaterial: MeshStandardMaterial;
  outlet: Object3D;
  hose: Mesh;
  hoseMaterial: MeshStandardMaterial;
  lastKey: string;
}

export interface ArmStation {
  arm: number;
  role: ArmRole;
  group: Group;
  bins: Bin[];
  tank: Tank | null;
  jar: ShakerJar | null;
}

export interface ArmPose {
  // The tool's hose port and the elbow joint, in world coordinates.
  port: Vector3 | null;
  elbow: Vector3 | null;
}

const binGeometry = new PlaneGeometry(1, 1);
const shredGeometry = new BoxGeometry(0.026, 0.0045, 0.0035);

// Flecks of dried oregano, for the herbs in the shaker jar (none outside a
// browser).
let herbs: CanvasTexture | null | undefined;
function herbTexture(): CanvasTexture | null {
  if (herbs !== undefined) {
    return herbs;
  }
  herbs = null;
  const context = canvas2d(128);
  if (!context) {
    return herbs;
  }
  context.fillStyle = '#c9c49a';
  context.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    const seed = hashOf(`oregano:${i}`);
    context.fillStyle = ['#5d6b2c', '#47561f', '#7a7a3a', '#3b4418'][seed % 4];
    context.fillRect(seed % 128, (seed >>> 8) % 128, 1 + (seed >>> 16) % 3, 1 + (seed >>> 18) % 2);
  }
  herbs = new CanvasTexture(context.canvas);
  herbs.wrapS = herbs.wrapT = RepeatWrapping;
  herbs.colorSpace = SRGBColorSpace;
  return herbs;
}

export class IngredientStations {
  readonly group = new Group();
  readonly stations: ArmStation[] = [];
  private readonly owned: Array<BufferGeometry | Material> = [];
  // Tanks and pans are polished food-grade steel, lighter than the counters.
  private readonly polished = this.own(new MeshStandardMaterial({ color: 0xc9ced3, metalness: 0.35, roughness: 0.3 }));

  constructor(
    // Per placement: its role and its index along the belt (the arm index
    // of the rig and of the station plan).
    placements: KitchenPlacement[],
    roles: ArmRole[],
    armIndex: number[],
    private readonly steel: MeshStandardMaterial,
    private readonly darkSteel: MeshStandardMaterial,
  ) {
    this.group.name = 'ingredient-stations';
    if (placements.length === 0) {
      return;
    }
    this.buildRack(placements);
    placements.forEach((placement, index) => {
      const role = roles[index];
      const arm = armIndex[index] ?? index;
      if (!role) {
        return;
      }
      const group = new Group();
      group.name = `arm-station-${arm + 1}`;
      group.position.set(placement.position.x, placement.position.y, placement.position.z);
      group.rotation.set(0, 0, placement.rotation.z);
      this.group.add(group);
      const station: ArmStation = { arm, role, group, bins: [], tank: null, jar: null };
      if (role.tool === 'sauce') {
        station.tank = this.buildTank(group, arm);
      } else {
        const cheese = role.tool === 'cheese';
        const layout = cheese ? CHEESE_BINS : GRIPPER_BINS;
        const size = cheese ? CHEESE_PAN : GRIPPER_PAN;
        const jar = !cheese && role.jar;
        if (jar) {
          const [lat, depth] = layout[JAR_BIN];
          station.jar = this.buildShaker(group, arm, lat, depth);
        }
        layout.slice(0, jar ? JAR_BIN : STATION_BINS[role.tool]).forEach(([lat, depth], index) => {
          station.bins.push(this.buildBin(group, arm, index, lat, depth, size, cheese));
        });
      }
      this.stations.push(station);
    });
    this.stations.sort((a, b) => a.arm - b.arm);
    // Stocked with the whole menu until a plan says what it needs.
    this.fill(null);
  }

  // Where the tool goes to take from a bin: the yaw of the arm base (rad,
  // 0 = over the belt) and how far behind the arm the bin is (metres).
  binTarget(arm: number, bin: number): { yaw: number; depth: number } | null {
    const station = this.stations.find(item => item.arm === arm);
    const target = station?.jar && bin === JAR_BIN
      ? station.jar.rest
      : station?.bins[bin % Math.max(1, station.bins.length)]?.position;
    if (!target) {
      return null;
    }
    // The tool points at -Y; turning the base by θ points it at (sin θ, -cos θ).
    return { yaw: Math.atan2(target.x, -target.y), depth: target.y };
  }

  // Where the tool goes into a bin (world coordinates): `above`, clear over
  // the middle of the pan, and `inside`, down among the pieces or the grated
  // cheese; for the shaker jar, over its base and down onto it, where the
  // gripper holds it.
  binPoints(arm: number, bin: number): { above: Vector3; inside: Vector3 } | null {
    const station = this.stations.find(item => item.arm === arm);
    if (!station) {
      return null;
    }
    station.group.updateWorldMatrix(true, false);
    const world = (point: Vector3) => station.group.localToWorld(point.clone());
    if (station.jar && bin === JAR_BIN) {
      const top = station.jar.rest;
      return { above: world(top.clone().setZ(top.z + BIN_CLEARANCE)), inside: world(top.clone().setZ(top.z + 0.005)) };
    }
    const target = station.bins[bin % Math.max(1, station.bins.length)];
    if (!target) {
      return null;
    }
    const rim = target.position;
    return {
      above: world(rim.clone().setZ(rim.z + BIN_CLEARANCE)),
      inside: world(rim.clone().setZ(rim.z - BIN_DIP)),
    };
  }

  // What a gripper takes from a bin: the material of its pieces and their
  // size (null for an empty bin or no such bin).
  binPieces(arm: number, bin: number): { material: MeshStandardMaterial; size: number } | null {
    const station = this.stations.find(item => item.arm === arm);
    const target = station?.bins[bin % Math.max(1, station.bins.length)];
    return target && target.pieces.visible ? { material: target.pieceMaterial, size: target.pieceSize } : null;
  }

  // The sauce in the tank of a sauce arm (its colour), for the stream from
  // its nozzle.
  sauceColour(arm: number): Color | null {
    return this.stations.find(item => item.arm === arm)?.tank?.sauceMaterial.color ?? null;
  }

  // The cheese a cheese arm grates from a bin (its colour), for the shreds
  // that fall from the hopper.
  binColour(arm: number, bin: number): Color | null {
    const station = this.stations.find(item => item.arm === arm);
    const target = station?.bins[bin % Math.max(1, station.bins.length)];
    return target?.shredMaterial && target.shreds?.visible ? target.shredMaterial.color : null;
  }

  // The shaker jar of an arm, if it has one.
  jarOf(arm: number): ShakerJar | null {
    return this.stations.find(item => item.arm === arm)?.jar ?? null;
  }

  // Stocks the stations with what the plan needs (the menu when null).
  fill(plan: StationPlan | null): void {
    const stock = plan ?? stockedStations(this.stations.length, []);
    for (const station of this.stations) {
      const keys = stock.stock[station.arm] ?? [];
      if (station.tank) {
        const sauce = keys.length > 0 ? stock.components.get(keys[0]) : undefined;
        this.fillTank(station.tank, sauce ?? houseSauce(station.role.lane));
        this.setTankLevel(station.tank, 0.92);
      }
      station.bins.forEach((bin, index) => {
        const key = index < keys.length ? keys[index] : undefined;
        const component = key ? stock.components.get(key) : undefined;
        this.fillBin(bin, component ?? null);
      });
      if (station.jar) {
        const jarred = stock.herbs[station.arm] ?? [];
        const herb = jarred.length > 0 ? stock.components.get(jarred[0]) : undefined;
        station.jar.herbs.color.set(herb ? visualOf(herb).color : '#5d6b2c').lerp(new Color(0x6b5a2a), 0.35);
      }
    }
  }

  // Lays each sauce hose from its tank to the nozzle of its arm, along the
  // arm (poses by arm index, world coordinates).
  updateHoses(poses: ArmPose[]): void {
    const inverse = new Matrix4();
    for (const station of this.stations) {
      const tank = station.tank;
      const pose = poses[station.arm];
      if (!tank || !pose?.port) {
        continue;
      }
      this.group.updateWorldMatrix(true, false);
      inverse.copy(this.group.matrixWorld).invert();
      const start = tank.outlet.getWorldPosition(new Vector3()).applyMatrix4(inverse);
      const port = pose.port.clone().applyMatrix4(inverse);
      const key = [start, port, pose.elbow ?? port].map(v => v.toArray().map(n => n.toFixed(3)).join()).join('|');
      if (key === tank.lastKey) {
        continue;
      }
      tank.lastKey = key;

      const up = new Vector3(0, 0, 1);
      const rise = start.clone().addScaledVector(up, 0.16);
      const points = [start, rise];
      if (pose.elbow) {
        const elbow = pose.elbow.clone().applyMatrix4(inverse).addScaledVector(up, 0.09);
        points.push(rise.clone().lerp(elbow, 0.5).addScaledVector(up, 0.06), elbow,
          elbow.clone().lerp(port, 0.55).addScaledVector(up, 0.05));
      } else {
        points.push(rise.clone().lerp(port, 0.5).addScaledVector(up, 0.12));
      }
      points.push(port);
      const curve = new CatmullRomCurve3(points, false, 'centripetal');
      tank.hose.geometry.dispose();
      tank.hose.geometry = new TubeGeometry(curve, 48, HOSE_RADIUS, 6, false);
    }
  }

  dispose(): void {
    for (const station of this.stations) {
      station.tank?.hose.geometry.dispose();
      station.bins.forEach(bin => {
        bin.pieceMaterial.dispose();
        bin.shredMaterial?.dispose();
        bin.pieces.dispose();
        bin.shreds?.dispose();
      });
    }
    this.owned.forEach(item => item.dispose());
    this.group.removeFromParent();
  }

  // ------------------------------------------------------------- building

  private own<T extends BufferGeometry | Material>(item: T): T {
    this.owned.push(item);
    return item;
  }

  private box(name: string, size: [number, number, number], at: [number, number, number], material: Material): Mesh {
    const mesh = new Mesh(this.own(new BoxGeometry(...size)), material);
    mesh.name = name;
    mesh.position.set(...at);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  // One rack behind all the arms, standing on the floor right behind the
  // counter: legs, the shelf and a back rail.
  private buildRack(placements: KitchenPlacement[]): void {
    const first = placements[0];
    const rack = new Group();
    rack.name = 'ingredient-rack';
    rack.position.set(first.position.x, first.position.y, first.position.z);
    rack.rotation.set(0, 0, first.rotation.z);
    this.group.add(rack);

    // Along the arms, in the first arm's frame.
    rack.updateMatrix();
    const toLocal = rack.matrix.clone().invert();
    const along = placements.map(placement =>
      new Vector3(placement.position.x, placement.position.y, placement.position.z).applyMatrix4(toLocal).x);
    const from = Math.min(...along) - 0.36;
    const to = Math.max(...along) + 0.36;
    const length = to - from;
    const middle = (from + to) / 2;
    const depth = RACK_BACK - RACK_FRONT;
    const centreY = (RACK_FRONT + RACK_BACK) / 2;
    const floor = -first.position.z;

    rack.add(this.box('rack-shelf', [length, depth, 0.025], [middle, centreY, SHELF_Z - 0.0125], this.steel));
    rack.add(this.box('rack-lip', [length, 0.012, 0.035], [middle, RACK_FRONT, SHELF_Z + 0.005], this.steel));
    rack.add(this.box('rack-back-rail', [length, 0.02, 0.03], [middle, RACK_BACK - 0.01, SHELF_Z + 0.32], this.steel));
    const legs = Math.max(2, Math.round(length / 1.2) + 1);
    for (let i = 0; i < legs; i++) {
      const x = from + 0.03 + (i / (legs - 1)) * (length - 0.06);
      for (const y of [RACK_FRONT + 0.02, RACK_BACK - 0.02]) {
        const height = SHELF_Z - floor + (y > centreY ? 0.33 : 0);
        rack.add(this.box(`rack-leg-${i}`, [0.03, 0.03, height], [x, y, floor + height / 2], this.steel));
      }
    }
  }

  private buildTank(group: Group, arm: number): Tank {
    const y = (RACK_FRONT + RACK_BACK) / 2;
    // The steel body has a tall sight window cut in its front (towards the
    // belt, -Y): a band of clear glass through which the sauce inside shows,
    // with its level, so one sees when the tank is running low.
    const z0 = SHELF_Z;
    const bottom = TANK_HEIGHT * WINDOW_BOTTOM;
    const top = TANK_HEIGHT * WINDOW_TOP;
    const band = (name: string, from: number, to: number, start: number, length: number, material: MeshStandardMaterial) => {
      const piece = new Mesh(this.own(new CylinderGeometry(TANK_RADIUS, TANK_RADIUS, to - from, 40, 1, true, start, length)
        .rotateX(Math.PI / 2)), material);
      piece.name = name;
      piece.position.set(0, y, z0 + (from + to) / 2);
      piece.castShadow = true;
      piece.receiveShadow = true;
      group.add(piece);
      return piece;
    };
    // (theta = 0 faces -Y once the cylinder is turned upright.)
    const inner = this.own(this.polished.clone());
    inner.side = DoubleSide;
    const tank = band(`sauce-tank-${arm + 1}`, 0, bottom, 0, Math.PI * 2, this.polished);
    band(`sauce-tank-${arm + 1}-wall`, bottom, top, WINDOW_ARC / 2, Math.PI * 2 - WINDOW_ARC, inner);
    band(`sauce-tank-${arm + 1}-top`, top, TANK_HEIGHT, 0, Math.PI * 2, this.polished);
    const base = new Mesh(this.own(new CircleGeometry(TANK_RADIUS, 40)), this.polished);
    base.position.set(0, y, z0 + 0.002);
    group.add(base);
    const glass = new Mesh(this.own(new CylinderGeometry(TANK_RADIUS + 0.001, TANK_RADIUS + 0.001, top - bottom, 16, 1, true,
      -WINDOW_ARC / 2, WINDOW_ARC).rotateX(Math.PI / 2)), this.own(new MeshStandardMaterial({ color: 0xf4f8f8, roughness: 0.05,
      metalness: 0, transparent: true, opacity: 0.18, depthWrite: false })));
    glass.name = `sauce-tank-${arm + 1}-window`;
    glass.position.set(0, y, z0 + (bottom + top) / 2);
    glass.renderOrder = 2;
    group.add(glass);
    // The window's frame: two steel bars and a scale of level marks.
    for (const side of [-1, 1]) {
      const angle = side * WINDOW_ARC / 2;
      group.add(this.box(`sauce-tank-${arm + 1}-window-frame`, [0.008, 0.008, top - bottom + 0.012],
        [Math.sin(angle) * (TANK_RADIUS + 0.002), y - Math.cos(angle) * (TANK_RADIUS + 0.002), z0 + (bottom + top) / 2],
        this.darkSteel));
    }
    for (let mark = 0; mark <= 4; mark++) {
      const angle = WINDOW_ARC / 2 - 0.02;
      group.add(this.box(`sauce-tank-${arm + 1}-level-mark`, [mark % 2 === 0 ? 0.014 : 0.008, 0.002, 0.0025],
        [Math.sin(angle) * (TANK_RADIUS + 0.004) - 0.006, y - Math.cos(angle) * (TANK_RADIUS + 0.004),
          z0 + bottom + (top - bottom) * (mark / 4)], this.darkSteel));
    }
    // The sauce: a column filling the tank up to its level.
    const sauceMaterial = this.own(new MeshStandardMaterial({ color: 0xb0301c, roughness: 0.3, metalness: 0 }));
    const sauce = new Mesh(this.own(new CylinderGeometry(TANK_RADIUS - 0.004, TANK_RADIUS - 0.004, 1, 32)
      .rotateX(Math.PI / 2).translate(0, 0, 0.5)), sauceMaterial);
    sauce.name = `sauce-tank-${arm + 1}-sauce`;
    sauce.position.set(0, y, z0 + 0.004);
    group.add(sauce);

    const lid = new Mesh(this.own(new SphereGeometry(TANK_RADIUS, 32, 8, 0, Math.PI * 2, 0, Math.PI / 2)
      .rotateX(Math.PI / 2).scale(1, 1, 0.35)), this.polished);
    lid.position.set(0, y, z0 + TANK_HEIGHT);
    lid.castShadow = true;
    group.add(lid);

    const ring = new Mesh(this.own(new CylinderGeometry(TANK_RADIUS + 0.006, TANK_RADIUS + 0.006, 0.02, 32)
      .rotateX(Math.PI / 2)), this.darkSteel);
    ring.position.set(0, y, z0 + TANK_HEIGHT - 0.01);
    group.add(ring);
    tank.userData['tank'] = true;

    // Outlet on the lid, where the hose starts.
    const nipple = new Mesh(this.own(new CylinderGeometry(0.016, 0.016, 0.05, 12).rotateX(Math.PI / 2)), this.darkSteel);
    nipple.position.set(0, y, SHELF_Z + TANK_HEIGHT + 0.045);
    group.add(nipple);
    const outlet = new Object3D();
    outlet.name = `sauce-tank-${arm + 1}-outlet`;
    outlet.position.set(0, y, SHELF_Z + TANK_HEIGHT + 0.07);
    group.add(outlet);

    const hoseMaterial = this.own(new MeshStandardMaterial({ color: 0xeeeeee, roughness: 0.35, metalness: 0 }));
    const hose = new Mesh(new TubeGeometry(new CatmullRomCurve3([new Vector3(), new Vector3(0, 0, 0.01)]), 2,
      HOSE_RADIUS, 6), hoseMaterial);
    hose.name = `sauce-hose-${arm + 1}`;
    hose.castShadow = true;
    this.group.add(hose);
    const state: Tank = { sauce, sauceMaterial, outlet, hose, hoseMaterial, lastKey: '' };
    this.setTankLevel(state, 0.9);
    return state;
  }

  private buildBin(group: Group, arm: number, index: number, lat: number, depth: number, [w, d]: [number, number],
    cheese: boolean): Bin {
    const name = `station-bin-${arm + 1}-${index + 1}`;
    const pan = new Group();
    pan.name = name;
    pan.position.set(lat, depth, SHELF_Z);
    group.add(pan);
    const wall = 0.006;
    pan.add(this.box(`${name}-floor`, [w, d, wall], [0, 0, wall / 2], this.polished));
    pan.add(this.box(`${name}-side-a`, [wall, d, PAN_HEIGHT], [-w / 2, 0, PAN_HEIGHT / 2], this.polished));
    pan.add(this.box(`${name}-side-b`, [wall, d, PAN_HEIGHT], [w / 2, 0, PAN_HEIGHT / 2], this.polished));
    pan.add(this.box(`${name}-side-c`, [w, wall, PAN_HEIGHT], [0, -d / 2, PAN_HEIGHT / 2], this.polished));
    pan.add(this.box(`${name}-side-d`, [w, wall, PAN_HEIGHT], [0, d / 2, PAN_HEIGHT / 2], this.polished));
    // A rolled rim, as on gastronorm pans.
    pan.add(this.box(`${name}-rim-a`, [w + 0.012, 0.008, 0.006], [0, -d / 2, PAN_HEIGHT], this.polished));
    pan.add(this.box(`${name}-rim-b`, [w + 0.012, 0.008, 0.006], [0, d / 2, PAN_HEIGHT], this.polished));

    // A heap: higher in the middle, up to the rim, each piece tilted as it
    // lies on the ones below; the floor shows between them at the corners.
    const heap = (seed: number, count: number, size: number, place: (matrix: Matrix4, i: number) => void) => {
      const matrix = new Matrix4();
      const rotation = new Quaternion();
      const tilt = new Quaternion();
      for (let i = 0; i < count; i++) {
        const a = hashOf(`${name}:${seed}:${i}`);
        const b = hashOf(`${name}:${seed}:${i}:b`);
        const u = ((a % 1000) / 1000 - 0.5) * 2;
        const v = (((a >>> 10) % 1000) / 1000 - 0.5) * 2;
        const x = u * (w / 2 - size * 0.35);
        const y = v * (d / 2 - size * 0.35);
        const centre = 1 - Math.min(1, (u * u + v * v) / 2);
        const z = wall + 0.004 + (PAN_HEIGHT - 0.012) * (0.25 + 0.75 * centre) * (0.55 + ((b % 100) / 100) * 0.45);
        rotation.setFromAxisAngle(new Vector3(0, 0, 1), ((a >>> 20) % 360) * (Math.PI / 180));
        tilt.setFromAxisAngle(new Vector3(1, 0, 0).applyAxisAngle(new Vector3(0, 0, 1), (b % 360) * (Math.PI / 180)),
          (((b >>> 9) % 100) / 100 - 0.5) * 0.9);
        matrix.compose(new Vector3(x, y, z), tilt.multiply(rotation), new Vector3(1, 1, 1));
        place(matrix, i);
      }
    };

    const pieceSize = Math.min(w, d) * 0.5;
    const pieceMaterial = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, alphaTest: 0.5, side: DoubleSide });
    const pieces = new InstancedMesh(binGeometry, pieceMaterial, PIECES_PER_BIN);
    pieces.name = `${name}-ingredient`;
    const scale = new Matrix4();
    heap(1, PIECES_PER_BIN, pieceSize, (matrix, i) => {
      const size = pieceSize * (0.8 + (hashOf(`${name}:size:${i}`) % 100) / 250);
      pieces.setMatrixAt(i, matrix.multiply(scale.makeScale(size, size, 1)));
    });
    pieces.castShadow = true;
    pieces.visible = false;
    pan.add(pieces);

    let shreds: InstancedMesh | null = null;
    let shredMaterial: MeshStandardMaterial | null = null;
    if (cheese) {
      shredMaterial = new MeshStandardMaterial({ color: 0xf3e6c0, roughness: 0.7 });
      shreds = new InstancedMesh(shredGeometry, shredMaterial, SHREDS_PER_BIN);
      shreds.name = `${name}-grated-cheese`;
      const tone = new Color();
      heap(2, SHREDS_PER_BIN, 0.02, (matrix, i) => {
        shreds!.setMatrixAt(i, matrix);
        shreds!.setColorAt(i, tone.setScalar(0.86 + (hashOf(`${name}:tone:${i}`) % 100) / 700));
      });
      shreds.castShadow = true;
      shreds.receiveShadow = true;
      shreds.visible = false;
      pan.add(shreds);
    }
    return { position: new Vector3(lat, depth, SHELF_Z + PAN_HEIGHT), pieces, shreds, pieceMaterial, shredMaterial, pieceSize };
  }

  // A holder on the rack and the shaker jar of oregano in it, lid down: a
  // clear jar showing the dried herbs, a perforated steel lid.
  private buildShaker(group: Group, arm: number, x: number, y: number): ShakerJar {
    const ring = new Mesh(this.own(new TorusGeometry(JAR_RADIUS + 0.008, 0.006, 8, 32)), this.steel);
    ring.name = `shaker-holder-${arm + 1}`;
    ring.position.set(x, y, HOLDER_Z);
    group.add(ring);
    for (const side of [-1, 1]) {
      group.add(this.box(`shaker-holder-${arm + 1}-post`, [0.01, 0.01, HOLDER_Z - SHELF_Z],
        [x + side * (JAR_RADIUS + 0.008), y, (HOLDER_Z + SHELF_Z) / 2], this.steel));
    }
    group.add(this.box(`shaker-holder-${arm + 1}-foot`, [JAR_RADIUS * 3, 0.06, 0.008], [x, y, SHELF_Z + 0.004], this.steel));

    const jar = new Group();
    jar.name = `shaker-jar-${arm + 1}`;
    // The jar's origin is the top of its (upturned) base, where the gripper
    // holds it; it hangs down from there, lid at the bottom.
    const glass = this.own(new MeshStandardMaterial({ color: 0xf4f8fa, roughness: 0.08, metalness: 0, transparent: true,
      opacity: 0.32, depthWrite: false }));
    const body = new Mesh(this.own(new CylinderGeometry(JAR_RADIUS, JAR_RADIUS, JAR_HEIGHT, 28, 1, true).rotateX(Math.PI / 2)), glass);
    body.position.z = -JAR_HEIGHT / 2;
    body.renderOrder = 2;
    jar.add(body);
    const base = new Mesh(this.own(new CylinderGeometry(JAR_RADIUS, JAR_RADIUS, 0.006, 28).rotateX(Math.PI / 2)), glass);
    base.position.z = -0.003;
    jar.add(base);
    const herbs = this.own(new MeshStandardMaterial({ color: 0x5d6b2c, roughness: 0.95, map: herbTexture() }));
    const fill = new Mesh(this.own(new CylinderGeometry(JAR_RADIUS - 0.003, JAR_RADIUS - 0.003, JAR_HEIGHT * 0.62, 24)
      .rotateX(Math.PI / 2)), herbs);
    fill.position.z = -JAR_HEIGHT + 0.016 + JAR_HEIGHT * 0.31;
    jar.add(fill);
    const lid = new Mesh(this.own(new CylinderGeometry(JAR_RADIUS + 0.003, JAR_RADIUS + 0.003, 0.022, 28)
      .rotateX(Math.PI / 2)), this.polished);
    lid.position.z = -JAR_HEIGHT - 0.006;
    jar.add(lid);
    // The holes of the lid, underneath.
    const holes = new InstancedMesh(this.own(new CircleGeometry(0.0028, 6)), this.darkSteel, 19);
    const matrix = new Matrix4();
    const flip = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI);
    let hole = 0;
    for (const [ring, count] of [[0, 1], [0.012, 6], [0.024, 12]] as Array<[number, number]>) {
      for (let k = 0; k < count; k++) {
        const angle = (k / count) * Math.PI * 2;
        matrix.compose(new Vector3(Math.cos(angle) * ring, Math.sin(angle) * ring, -JAR_HEIGHT - 0.0175), flip,
          new Vector3(1, 1, 1));
        holes.setMatrixAt(hole++, matrix);
      }
    }
    jar.add(holes);
    const rest = new Vector3(x, y, HOLDER_Z + JAR_HEIGHT * 0.55);
    jar.position.copy(rest);
    group.add(jar);
    return { group: jar, rest, herbs };
  }

  private fillBin(bin: Bin, component: PizzaComponentView | null): void {
    bin.pieces.visible = false;
    if (bin.shreds) {
      bin.shreds.visible = false;
    }
    if (!component) {
      return;
    }
    const visual = visualOf(component);
    // Grated cheese is drawn as shreds of its colour: a photo of a whole
    // cheese would not look grated.
    if (bin.shreds && bin.shredMaterial) {
      bin.shredMaterial.color.set(visual.color).lerp(new Color(0xfff6dc), 0.45);
      bin.shreds.visible = true;
      bin.shreds.userData['ingredient'] = component.name;
      return;
    }
    if (visual.photo) {
      bin.pieceMaterial.map = photoTexture(visual.photo);
      bin.pieceMaterial.color.set(0xffffff);
    } else {
      bin.pieceMaterial.map = null;
      bin.pieceMaterial.color.set(visual.color);
    }
    bin.pieceMaterial.needsUpdate = true;
    bin.pieces.visible = true;
    bin.pieces.userData['ingredient'] = component.name;
  }

  // How full (0..1) the sauce tank of an arm is: the sauce shows up to there.
  setLevel(arm: number, level: number): void {
    const tank = this.stations.find(item => item.arm === arm)?.tank;
    if (tank) {
      this.setTankLevel(tank, level);
    }
  }

  private setTankLevel(tank: Tank, level: number): void {
    const fill = Math.min(1, Math.max(0.02, level));
    tank.sauce.scale.z = (TANK_HEIGHT - 0.01) * fill;
  }

  private fillTank(tank: Tank, sauce: PizzaComponentView): void {
    const visual = visualOf(sauce);
    // The sauce's colour, glossy (a photo would not read as a liquid level).
    tank.sauceMaterial.color.set(visual.color);
    tank.sauceMaterial.needsUpdate = true;
    // The hose is translucent food-grade tubing: it takes the sauce colour.
    tank.hoseMaterial.color.set(0xf2f2ee).lerp(new Color(visual.color), 0.8);
  }
}
