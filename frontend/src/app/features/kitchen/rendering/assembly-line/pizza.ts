// 3D pizza of the kitchen viewer (VIS03, VIS08).

import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';

import {
  hashOf,
  layerOf,
  placePieces,
  visualOf,
  type IngredientVisual,
  type PieceShape,
} from '../../../../shared/pizza-visual/ingredient-visuals';
import { clamp01, seededRandom as seeded, smooth as smoothstep } from '../../../../shared/math/numeric';
import { isSlicedCheese } from '../../domain/arm-stations';
import type { PizzaComponentView } from '../../domain/kitchen-schedule';
import { photoTexture } from './ingredient-photo-texture';

// Radius of the traditional (two dough units) pizza, in metres.
export const PIZZA_RADIUS = 0.17;

// The studio draws pizzas 340 units wide.
const STUDIO_DIAMETER = 340;

const DOUGH_HEIGHT = 0.016;
const SAUCE_Z = 0.0175;
const CHEESE_Z = 0.0225;
const TOPPING_Z = 0.0275;
const DROP_HEIGHT = 0.14;
// The thin steel pan the dough falls onto at the dispenser and rides on along
// the belt, into the oven and out (the pizza lies on top of it).
export const PAN_HEIGHT = 0.004;
// Dark spots on the rim and blisters on the cheese of a baked pizza.
const CHAR_SPOTS = 64;
const BLISTERS = 46;


export interface PizzaRecipe {
  // Stable key (work item id): the same pizza always gets the same pieces.
  key: string;
  doughUnits: number;
  components: PizzaComponentView[];
}

export function pizzaRadiusFor(doughUnits: number): number {
  const units = Math.max(1, Math.round(doughUnits));
  return [0.135, PIZZA_RADIUS, 0.195, 0.215][Math.min(units, 4) - 1];
}

// ---------------------------------------------------------------- geometries

let geometryCache: Map<string, BufferGeometry> | null = null;

function shared(key: string, build: () => BufferGeometry): BufferGeometry {
  geometryCache ??= new Map();
  let geometry = geometryCache.get(key);
  if (!geometry) {
    geometry = build();
    geometryCache.set(key, geometry);
  }
  return geometry;
}

const flatDisc = (segments: number) =>
  new CylinderGeometry(1, 1, 1, segments).rotateX(Math.PI / 2);

function mushroomShape(): BufferGeometry {
  const shape = new Shape();
  shape.moveTo(-0.18, -0.5);
  shape.lineTo(0.18, -0.5);
  shape.lineTo(0.16, -0.2);
  shape.absarc(0, -0.2, 0.5, 0, Math.PI, false);
  shape.lineTo(-0.16, -0.2);
  shape.closePath();
  return new ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false });
}

function leafShape(): BufferGeometry {
  const shape = new Shape();
  shape.moveTo(0, -0.5);
  shape.bezierCurveTo(0.45, -0.25, 0.4, 0.25, 0, 0.5);
  shape.bezierCurveTo(-0.4, 0.25, -0.45, -0.25, 0, -0.5);
  return new ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false });
}

// One piece of each kind, one unit across, lying flat on the pizza (Z up).
function pieceGeometry(shape: PieceShape, partial: boolean): BufferGeometry {
  switch (shape) {
    case 'round': return shared('round', () => flatDisc(20).scale(0.5, 0.5, 0.12));
    case 'ring': return partial
      ? shared('ring-arc', () => new TorusGeometry(0.4, 0.09, 5, 14, Math.PI * 1.3))
      : shared('ring', () => new TorusGeometry(0.4, 0.1, 6, 16));
    case 'mushroom': return shared('mushroom', mushroomShape);
    case 'leaf': return shared('leaf', leafShape);
    case 'chunk': return shared('chunk', () => new BoxGeometry(1, 0.7, 0.16));
    case 'cube': return shared('cube', () => new BoxGeometry(0.62, 0.62, 0.5));
    case 'kernel': return shared('kernel', () => new SphereGeometry(0.5, 8, 6).scale(1, 0.8, 0.7));
    case 'shrimp': return shared('shrimp', () => new TorusGeometry(0.33, 0.16, 6, 12, Math.PI * 1.3));
    case 'fish': return shared('fish', () => new SphereGeometry(0.5, 10, 6).scale(1, 0.22, 0.12));
    case 'tomato': return shared('tomato', () => new SphereGeometry(0.5, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2)
      .rotateX(Math.PI / 2).scale(1, 1, 0.6));
    case 'nut': return shared('nut', () => new SphereGeometry(0.5, 10, 7).scale(1, 0.8, 0.45));
    case 'drizzle': return shared('drizzle', () => flatDisc(14).scale(0.5, 0.5, 0.03));
    default: return shared('crumble', () => new IcosahedronGeometry(0.5, 0).scale(1, 1, 0.5));
  }
}

// ------------------------------------------------------------------ textures

// The photos of the pizza studio are the textures of the 3D ingredients: each topping piece is a
// small photo decal, and the dough and the sauce are discs with their photo (ingredient-photo-
// texture.ts).
const photoPiece = () => shared('photo-piece', () => new PlaneGeometry(1, 1));

// ----------------------------------------------------------------- materials

const RAW_DOUGH = new Color(0xecd3a2);
const BAKED_DOUGH = new Color(0xc4853f);
const MELTED_CHEESE = new Color(0xeec36a);
// Melted mozzarella: creamy, a little golden, glossy.
const MELT_CREAM = new Color(0xf7e9c4);
const MELT_GOLD = new Color(0xe8bf68);
const BUFFALO = new Color(0xfbf9f2);
// Multiplies a photo texture as it bakes (browner, a little darker).
const BAKED_TINT = new Color(0xd9a56b);

function material(color: Color | string | number, roughness: number, metalness = 0): MeshStandardMaterial {
  return new MeshStandardMaterial({ color, roughness, metalness });
}

// ------------------------------------------------------------------- layers

interface Layer {
  component: PizzaComponentView | null;
  object: Object3D;
  // Draws the layer when amount (0..1) of it has been deposited.
  reveal(amount: number): void;
  bake(amount: number): void;
  // How many pieces it is put on with (none for a spread layer).
  readonly count?: number;
  // Where piece k ends up on the pizza (world coordinates), for the arm that
  // puts it there.
  spot?(k: number, target: Vector3): Vector3 | null;
  // Where the sauce lands when amount (0..1) of it is on (world coordinates):
  // the head of its spiral, for the nozzle's stream.
  head?(amount: number, target: Vector3): Vector3 | null;
}

class PieceLayer implements Layer {
  readonly object: InstancedMesh;
  private readonly finals: Matrix4[] = [];
  private shown = -1;
  private readonly baseColor: Color;

  constructor(
    readonly component: PizzaComponentView | null,
    geometry: BufferGeometry,
    private readonly mat: MeshStandardMaterial,
    placements: Array<{ x: number; y: number; z: number; rotation: number; scale: Vector3; color: Color }>,
  ) {
    this.object = new InstancedMesh(geometry, mat, Math.max(1, placements.length));
    this.object.castShadow = true;
    this.object.receiveShadow = true;
    this.baseColor = mat.color.clone();

    const quaternion = new Quaternion();
    const axis = new Vector3(0, 0, 1);
    placements.forEach((piece, index) => {
      quaternion.setFromAxisAngle(axis, piece.rotation);
      const matrix = new Matrix4().compose(new Vector3(piece.x, piece.y, piece.z), quaternion, piece.scale);
      this.finals.push(matrix);
      this.object.setColorAt(index, piece.color);
    });
    this.reveal(0);
  }

  get count(): number {
    return this.finals.length;
  }

  spot(k: number, target: Vector3): Vector3 | null {
    const final = this.finals[k];
    if (!final) {
      return null;
    }
    this.object.updateWorldMatrix(true, false);
    return this.object.localToWorld(target.setFromMatrixPosition(final));
  }

  // Pieces drop one after the other: the last one shown is still falling.
  reveal(amount: number): void {
    const count = this.finals.length;
    if (count === 0 || amount === this.shown) {
      this.object.visible = count > 0 && amount > 0;
      return;
    }
    this.shown = amount;

    const exact = amount * count;
    const visible = Math.min(count, Math.ceil(exact));
    this.object.visible = visible > 0;
    this.object.count = visible;

    const falling = new Matrix4();
    const position = new Vector3();
    const quaternion = new Quaternion();
    const scale = new Vector3();

    for (let index = 0; index < visible; index++) {
      const piece = Math.min(1, exact - index);
      if (piece >= 1) {
        this.object.setMatrixAt(index, this.finals[index]);
        continue;
      }
      this.finals[index].decompose(position, quaternion, scale);
      const fall = (1 - piece) * (1 - piece);
      position.z += fall * DROP_HEIGHT;
      falling.compose(position, quaternion, scale.multiplyScalar(0.4 + 0.6 * piece));
      this.object.setMatrixAt(index, falling);
    }
    this.object.instanceMatrix.needsUpdate = true;
    if (this.object.instanceColor) {
      this.object.instanceColor.needsUpdate = true;
    }
    this.object.computeBoundingSphere();
  }

  bake(amount: number, target: Color = this.baseColor.clone().multiplyScalar(0.82)): void {
    this.mat.color.copy(this.baseColor).lerp(target, amount);
  }

  get material(): MeshStandardMaterial {
    return this.mat;
  }
}

// The sauce is put on as the nozzle draws it: a spiral from the middle out to
// the rim. What has been poured shows where the nozzle has passed, in soft
// blobs that keep spreading a little for a moment after they land, so the
// edges are irregular, never a growing disc nor a crisp line; at the end it
// covers the whole disc. The shape is a mask (alphaMap) painted on a canvas.
const SPIRAL_TURNS = 3;
const SPIRAL_START = 0.12;
// Half the width of the trail (unit disc) as it lands, and once spread.
const TRAIL_LANDED = 0.11;
const TRAIL_SPREAD = 0.19;
// How long (share of the pour) the sauce takes to spread.
const SPREAD_SHARE = 0.1;
const MASK_SIZE = 256;
const MASK_STEPS = 420;

function spiralPoint(s: number, target: Vector3): Vector3 {
  const radius = SPIRAL_START + (1 - SPIRAL_START) * s;
  const angle = 2 * Math.PI * SPIRAL_TURNS * s;
  return target.set(Math.sin(angle) * radius, -Math.cos(angle) * radius, 0);
}

class SauceLayer implements Layer {
  private readonly canvas: HTMLCanvasElement | null;
  private readonly context: CanvasRenderingContext2D | null;
  private readonly mask: CanvasTexture | null;
  private painted = -1;

  constructor(
    readonly component: PizzaComponentView | null,
    readonly object: Mesh,
    radius: number,
    private readonly mat: MeshStandardMaterial,
    private readonly raw: Color,
    private readonly baked: Color,
    private readonly seed: number,
    onTexture: (texture: CanvasTexture) => void,
  ) {
    object.scale.set(radius, radius, 1);
    this.canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
    this.context = this.canvas?.getContext('2d') ?? null;
    if (this.canvas && this.context) {
      this.canvas.width = this.canvas.height = MASK_SIZE;
      this.mask = new CanvasTexture(this.canvas);
      onTexture(this.mask);
      mat.alphaMap = this.mask;
      mat.alphaTest = 0.5;
      mat.needsUpdate = true;
    } else {
      this.mask = null;
    }
    this.reveal(0);
  }

  reveal(amount: number): void {
    const a = clamp01(amount);
    this.object.visible = a > 0;
    // Painted again only when it changed (to a 1/500 of the pour).
    const step = Math.round(a * 500);
    if (!this.context || !this.mask || step === this.painted || a <= 0) {
      return;
    }
    this.painted = step;
    this.paint(a);
    this.mask.needsUpdate = true;
  }

  head(amount: number, target: Vector3): Vector3 {
    this.object.updateWorldMatrix(true, false);
    return this.object.localToWorld(spiralPoint(clamp01(amount), target));
  }

  bake(amount: number): void {
    this.mat.color.copy(this.raw).lerp(this.baked, amount);
  }

  private paint(amount: number): void {
    const g = this.context!;
    const size = MASK_SIZE;
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000';
    g.fillRect(0, 0, size, size);
    if (amount >= 1) {
      g.fillStyle = '#fff';
      g.fillRect(0, 0, size, size);
      return;
    }
    g.globalCompositeOperation = 'lighter';
    const point = new Vector3();
    const steps = Math.max(1, Math.ceil(amount * MASK_STEPS));
    for (let i = 0; i <= steps; i++) {
      const s = (i / steps) * amount;
      spiralPoint(s, point);
      const radius = point.length();
      // Spreads after it lands; the last turn reaches the rim.
      const age = clamp01((amount - s) / SPREAD_SHARE);
      let r = TRAIL_LANDED + (TRAIL_SPREAD - TRAIL_LANDED) * Math.sqrt(age);
      if (s > 1 - 1 / SPIRAL_TURNS) {
        r = Math.max(r * (0.6 + 0.4 * age), (1 - radius) * age);
      }
      // A little irregular, as a poured liquid is.
      r *= 0.85 + 0.3 * noise(this.seed + i * 0.37);
      const x = (point.x * 0.5 + 0.5) * size;
      const y = (1 - (point.y * 0.5 + 0.5)) * size;
      const pr = Math.max(1, r * 0.5 * size);
      const blob = g.createRadialGradient(x, y, 0, x, y, pr);
      blob.addColorStop(0, 'rgba(255,255,255,0.55)');
      blob.addColorStop(0.6, 'rgba(255,255,255,0.4)');
      blob.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = blob;
      g.beginPath();
      g.arc(x, y, pr, 0, Math.PI * 2);
      g.fill();
    }
  }
}

function noise(x: number): number {
  const v = Math.sin(x * 12.9898) * 43758.5453;
  return v - Math.floor(v);
}

interface MeltPools {
  mesh: InstancedMesh;
  material: MeshStandardMaterial;
  pools: Array<{ x: number; y: number; size: number; stretch: number; turn: number }>;
  z: number;
}

// Cheese: put on fresh (shreds, or slices of buffalo mozzarella) and melted in the oven.
class CheeseLayer implements Layer {
  readonly object = new Group();
  private deposited = 0;
  private baked = 0;

  constructor(
    readonly component: PizzaComponentView | null,
    private readonly fresh: PieceLayer,
    private readonly freshMaterial: MeshStandardMaterial,
    private readonly freshColour: Color,
    private readonly melt: MeltPools,
    private readonly z: number,
    // How much flatter the fresh pieces end up (0..1).
    private readonly flatten: number,
  ) {
    this.object.name = fresh.object.name;
    fresh.object.name = `${fresh.object.name}-pieces`;
    this.object.add(melt.mesh, fresh.object);
  }

  get count(): number {
    return this.fresh.count;
  }

  spot(k: number, target: Vector3): Vector3 | null {
    return this.fresh.spot(k, target);
  }

  reveal(amount: number): void {
    this.deposited = amount;
    this.fresh.reveal(amount);
    this.layMelt();
  }

  bake(amount: number): void {
    this.baked = amount;
    const melted = smoothstep((amount - 0.08) / 0.62);
    this.freshMaterial.color.copy(this.freshColour).lerp(MELTED_CHEESE, melted * this.flatten * 0.7);
    // Flatter, but around its own height: it stays on the pizza.
    const flat = 1 - this.flatten * melted;
    this.fresh.object.scale.z = flat;
    this.fresh.object.position.z = this.z * (1 - flat);
    this.melt.material.color.copy(MELT_CREAM).lerp(MELT_GOLD, smoothstep((amount - 0.45) / 0.55));
    this.layMelt();
  }

  // The pools under the pieces deposited so far, as big as the melting.
  private layMelt(): void {
    const melted = smoothstep((this.baked - 0.08) / 0.62);
    const mesh = this.melt.mesh;
    const count = Math.round(this.melt.pools.length * clamp01(this.deposited));
    mesh.visible = melted > 0 && count > 0;
    if (!mesh.visible) {
      return;
    }
    mesh.count = count;
    const matrix = new Matrix4();
    const turn = new Quaternion();
    const axis = new Vector3(0, 0, 1);
    this.melt.pools.slice(0, count).forEach((pool, index) => {
      const size = pool.size * (0.35 + 0.65 * melted);
      turn.setFromAxisAngle(axis, pool.turn);
      matrix.compose(new Vector3(pool.x, pool.y, this.melt.z - 0.0012 + index * 0.00002), turn,
        new Vector3(size, size * pool.stretch, 0.0016 + 0.0024 * (1 - melted)));
      mesh.setMatrixAt(index, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }
}

// --------------------------------------------------------------------- model

// The model behind each pizza group (kept out of userData, which three.js
// serialises when an object is cloned).
const MODELS = new WeakMap<Object3D, PizzaModel>();

export class PizzaModel {
  readonly group = new Group();
  readonly radius: number;
  private readonly layers = new Map<number, Layer>();
  private readonly base: Layer;
  private readonly materials: MeshStandardMaterial[] = [];
  private readonly textures: CanvasTexture[] = [];
  private readonly charSpots: InstancedMesh;
  // Where the spots sit on the rim tube: around the pizza and around the tube.
  private readonly spotPlaces: Array<{ a: number; phi: number; size: number; long: number }> = [];
  // The rim (a torus): radius, half thickness across and up, height of its
  // centre (in the pizza), for the spots to sit on its surface as it puffs.
  private rim = { radius: 0, tube: 0, centre: 0, half: 0 };
  // Golden-brown blisters on the cheese as it bakes (null without cheese).
  private readonly blisters: InstancedMesh | null;
  private bakeAmount = -1;
  // Where the cheese browns: anywhere on a grated cheese, on the slices of a
  // sliced one (empty: anywhere).
  private readonly blisterSpots: Array<{ x: number; y: number; size: number }> = [];

  constructor(recipe: PizzaRecipe) {
    this.radius = pizzaRadiusFor(recipe.doughUnits);
    this.group.name = `pizza-${recipe.key}`;
    this.group.userData['isPizza'] = true;
    MODELS.set(this.group, this);

    const unit = (2 * this.radius) / STUDIO_DIAMETER;
    const visuals = recipe.components.map(component => ({
      component,
      visual: visualOf({ id: component.id, name: component.name, typeCode: component.typeCode }),
    }));

    const doughIndex = visuals.findIndex(({ visual }) => visual.layer === 'dough');
    const dough = doughIndex >= 0 ? visuals[doughIndex] : null;
    this.base = this.buildDough(dough?.component ?? null, dough?.visual ?? null);
    this.group.add(this.base.object);
    if (doughIndex >= 0) {
      this.layers.set(doughIndex, this.base);
    }

    const inner = this.radius * 0.84 * (dough?.visual.inner ?? 1);
    let cheeseCount = 0;
    let sauceCount = 0;

    visuals.forEach(({ component, visual }, index) => {
      if (index === doughIndex) {
        return;
      }
      let layer: Layer;
      if (visual.layer === 'dough') {
        // A second dough cannot be drawn: it shows with the first one.
        layer = { component, object: new Object3D(), reveal: () => undefined, bake: () => undefined };
      } else if (visual.layer === 'sauce') {
        layer = this.buildSauce(component, visual, inner, sauceCount++);
      } else if (visual.layer === 'cheese') {
        layer = this.buildCheese(component, visual, inner, recipe.key, cheeseCount++);
      } else {
        layer = this.buildTopping(component, visual, inner, unit);
      }
      this.group.add(layer.object);
      this.layers.set(index, layer);
    });

    // Everything lies on the pan.
    this.group.children.forEach(child => {
      child.position.z += PAN_HEIGHT;
    });
    this.group.add(this.buildPan());

    this.charSpots = this.buildCharSpots(recipe.key);
    this.group.add(this.charSpots);
    this.blisters = cheeseCount > 0 ? this.buildBlisters(recipe.key, inner) : null;
    if (this.blisters) {
      this.group.add(this.blisters);
    }

    this.group.traverse(object => {
      if (object instanceof Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });
    this.setBake(0);
  }

  // Index of each component in the recipe that has its own layer.
  get componentIndices(): number[] {
    return [...this.layers.keys()];
  }

  // How many pieces a component is put on with (0 for spread layers).
  pieceCount(componentIndex: number): number {
    return this.layers.get(componentIndex)?.count ?? 0;
  }

  // Where piece k of a component ends up on the pizza (world coordinates);
  // null for a spread layer.
  pieceSpot(componentIndex: number, k: number, target: Vector3): Vector3 | null {
    return this.layers.get(componentIndex)?.spot?.(k, target) ?? null;
  }

  // Where the sauce of a component lands when amount (0..1) of it is on
  // (world coordinates); null for any other layer.
  sauceHead(componentIndex: number, amount: number, target: Vector3): Vector3 | null {
    return this.layers.get(componentIndex)?.head?.(amount, target) ?? null;
  }

  // amount (0..1) of the component at this index of the recipe is on the pizza.
  setDeposit(componentIndex: number, amount: number): void {
    const layer = this.layers.get(componentIndex);
    layer?.reveal(Math.min(1, Math.max(0, amount)));
  }

  setAllDeposited(): void {
    this.layers.forEach(layer => layer.reveal(1));
  }

  setBake(amount: number): void {
    const value = Math.min(1, Math.max(0, amount));
    if (value === this.bakeAmount) {
      return;
    }
    this.bakeAmount = value;
    this.layers.forEach(layer => layer.bake(value));
    if (!this.layers.size) {
      this.base.bake(value);
    }
    // In the oven the crust darkens at the rim spot by spot, and the cheese
    // blisters, more and more as it bakes.
    // Dark leopard spots on top of the crust, where the flame licks it.
    const spots = Math.round(CHAR_SPOTS * clamp01((value - 0.4) / 0.55));
    this.charSpots.count = spots;
    this.charSpots.visible = spots > 0;
    if (spots > 0) {
      this.layCharSpots(smoothstep(value));
    }
    if (this.blisters) {
      const blisters = Math.round(BLISTERS * clamp01((value - 0.4) / 0.6));
      this.blisters.count = blisters;
      this.blisters.visible = blisters > 0;
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    this.group.traverse(object => {
      if (object instanceof InstancedMesh) {
        object.dispose();
      }
    });
    this.materials.forEach(item => item.dispose());
    this.materials.length = 0;
    this.textures.forEach(item => item.dispose());
    this.textures.length = 0;
  }

  private own(item: MeshStandardMaterial): MeshStandardMaterial {
    this.materials.push(item);
    return item;
  }

  private buildDough(component: PizzaComponentView | null, visual: IngredientVisual | null): Layer {
    const group = new Group();
    group.name = 'pizza-dough';
    const raw = visual ? new Color(visual.color).lerp(RAW_DOUGH, 0.55) : RAW_DOUGH.clone();
    const baked = raw.clone().lerp(BAKED_DOUGH, 0.85);
    const doughMaterial = this.own(material(raw, 0.9));
    const radius = this.radius * (visual?.scale ?? 1);

    const disc = new Mesh(shared('disc-40', () => flatDisc(40)), doughMaterial);
    disc.scale.set(radius, radius, DOUGH_HEIGHT);
    disc.position.z = DOUGH_HEIGHT / 2;
    group.add(disc);

    // The dough photo on top of the disc; it browns with the rest.
    let top: MeshStandardMaterial | null = null;
    if (visual?.photo) {
      top = this.own(new MeshStandardMaterial({
        map: photoTexture(visual.photo), roughness: 0.9, alphaTest: 0.5, color: 0xffffff,
      }));
      const face = new Mesh(shared('disc-face', () => new CircleGeometry(1, 48)), top);
      face.name = 'pizza-dough-photo';
      face.scale.set(radius * 1.02, radius * 1.02, 1);
      face.position.z = DOUGH_HEIGHT + 0.0004;
      face.receiveShadow = true;
      group.add(face);
    }

    const rim = new Mesh(shared('rim', () => new TorusGeometry(1, 0.1, 8, 48)), doughMaterial);
    const rimRadius = radius - radius * 0.07;
    rim.scale.set(rimRadius, rimRadius, rimRadius);
    rim.scale.z = (visual?.inner ?? 1) > 1 ? radius * 0.6 : radius;
    rim.position.z = DOUGH_HEIGHT + 0.002;
    group.add(rim);

    const rimHeight = rim.scale.z;
    this.rim = { radius: rimRadius, tube: 0.1 * rimRadius, centre: PAN_HEIGHT + rim.position.z, half: 0.1 * rimHeight };
    return {
      component,
      object: group,
      reveal: amount => { group.visible = amount > 0; },
      bake: amount => {
        doughMaterial.color.copy(raw).lerp(baked, amount);
        top?.color.setRGB(1, 1, 1).lerp(BAKED_TINT, amount);
        // The crust rises in the heat: the rim puffs up and out.
        const rise = smoothstep(amount);
        // (Only the rim: the base keeps its height so the sauce stays on top.)
        rim.scale.set(rimRadius * (1 + 0.025 * rise), rimRadius * (1 + 0.025 * rise), rimHeight * (1 + 0.55 * rise));
      },
    };
  }

  private buildSauce(component: PizzaComponentView, visual: IngredientVisual, inner: number, order: number): Layer {
    const seed = hashOf(`${component.id}:${order}`) % 1000;
    const keep = (texture: CanvasTexture) => this.textures.push(texture);
    if (visual.photo) {
      // The sauce photo, turned differently on each pizza.
      const white = new Color(0xffffff);
      const photoMaterial = this.own(new MeshStandardMaterial({
        map: photoTexture(visual.photo), roughness: 0.45, alphaTest: 0.5, color: white,
      }));
      const disc = new Mesh(shared('disc-face', () => new CircleGeometry(1, 48)), photoMaterial);
      disc.name = `pizza-sauce-${component.id}`;
      disc.position.z = SAUCE_Z + order * 0.0008;
      disc.rotation.z = (hashOf(`${component.id}:${order}`) % 360) * (Math.PI / 180);
      disc.receiveShadow = true;
      return new SauceLayer(component, disc, inner * (order === 0 ? 1.04 : 0.7), photoMaterial, white,
        BAKED_TINT.clone().lerp(white, 0.3), seed, keep);
    }
    const raw = new Color(visual.color);
    const sauceMaterial = this.own(material(raw, 0.5));
    const mesh = new Mesh(shared('disc-face', () => new CircleGeometry(1, 48)), sauceMaterial);
    mesh.name = `pizza-sauce-${component.id}`;
    mesh.position.z = SAUCE_Z + order * 0.0008 + 0.002;
    mesh.receiveShadow = true;
    return new SauceLayer(component, mesh, inner * (order === 0 ? 1 : 0.7), sauceMaterial, raw,
      raw.clone().multiplyScalar(0.8), seed, keep);
  }

  private buildCheese(
    component: PizzaComponentView,
    visual: IngredientVisual,
    inner: number,
    key: string,
    order: number,
  ): Layer {
    const random = seeded(hashOf(`${key}:${component.id}`));
    const z = CHEESE_Z + order * 0.001;
    if (isSlicedCheese(component)) {
      return this.buildSlicedCheese(component, inner, random, z);
    }
    const cheeseMaterial = this.own(material(0xffffff, 0.55));
    const tones = [new Color(visual.color), new Color(visual.accent), new Color(visual.color).lerp(new Color(0xffffff), 0.3)];
    const shreds = Math.round(150 * (inner / (PIZZA_RADIUS * 0.84)) ** 2);
    const placements = Array.from({ length: shreds }, () => {
      const r = inner * 0.98 * Math.sqrt(random());
      const a = random() * Math.PI * 2;
      return {
        x: Math.cos(a) * r,
        y: Math.sin(a) * r,
        z: z + random() * 0.004,
        rotation: random() * Math.PI,
        scale: new Vector3(0.7 + random() * 0.7, 1, 1),
        color: tones[Math.floor(random() * tones.length)],
      };
    });
    const fresh = new PieceLayer(component, shared('shred', () => new BoxGeometry(0.034, 0.006, 0.005)),
      cheeseMaterial, placements);
    fresh.object.name = `pizza-cheese-${component.id}`;

    // As it bakes the shreds melt into one creamy sheet, pools that grow and
    // join, with strands of the shreds still showing on it.
    const pools = Math.round(34 * (inner / (PIZZA_RADIUS * 0.84)) ** 2);
    const melt = Array.from({ length: pools }, (_, index) => {
      const r = inner * 0.86 * Math.sqrt((index + random()) / pools);
      const a = random() * Math.PI * 2;
      return { x: Math.cos(a) * r, y: Math.sin(a) * r, size: inner * (0.2 + random() * 0.1), stretch: 0.75 + random() * 0.5,
        turn: random() * Math.PI };
    });
    return new CheeseLayer(component, fresh, cheeseMaterial, new Color(0xffffff), this.buildMelt(component, melt, z),
      z, 0.9);
  }

  // Buffalo mozzarella: torn round slices of the ball, laid on by the
  // gripper; in the oven each one melts into a glossy round pool.
  private buildSlicedCheese(component: PizzaComponentView, inner: number, random: () => number, z: number): Layer {
    const sliceMaterial = this.own(material(BUFFALO, 0.42));
    const count = Math.max(6, Math.round(10 * (inner / (PIZZA_RADIUS * 0.84)) ** 2));
    const slices: Array<{ x: number; y: number; size: number }> = [];
    // Spread out evenly (a slice never lies on another).
    for (let tries = 0; slices.length < count && tries < count * 60; tries++) {
      const r = inner * 0.78 * Math.sqrt(random());
      const a = random() * Math.PI * 2;
      const size = inner * (0.15 + random() * 0.05);
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (slices.every(other => Math.hypot(other.x - x, other.y - y) > (other.size + size) * 0.95)) {
        slices.push({ x, y, size });
      }
    }
    const placements = slices.map(slice => ({
      x: slice.x,
      y: slice.y,
      z,
      rotation: random() * Math.PI * 2,
      scale: new Vector3(slice.size, slice.size * (0.85 + random() * 0.2), 0.011),
      color: BUFFALO.clone().lerp(new Color(0xf1ead8), random() * 0.5),
    }));
    // A slice of the ball: round, thick in the middle, torn edge.
    const geometry = shared('mozzarella-slice', () => new SphereGeometry(1, 18, 7, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2));
    const fresh = new PieceLayer(component, geometry, sliceMaterial, placements);
    fresh.object.name = `pizza-cheese-${component.id}`;
    this.blisterSpots.push(...slices);
    const melt = slices.map(slice => ({ ...slice, size: slice.size * 1.45, stretch: 0.9 + random() * 0.2, turn: random() * Math.PI }));
    return new CheeseLayer(component, fresh, sliceMaterial, BUFFALO, this.buildMelt(component, melt, z), z, 0.82);
  }

  private buildMelt(
    component: PizzaComponentView,
    pools: Array<{ x: number; y: number; size: number; stretch: number; turn: number }>,
    z: number,
  ): MeltPools {
    const meltMaterial = this.own(new MeshStandardMaterial({ color: MELT_CREAM, roughness: 0.32,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    // A flat dome: a pool of melted cheese.
    const geometry = shared('melt-pool', () => new SphereGeometry(1, 20, 4, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2));
    const mesh = new InstancedMesh(geometry, meltMaterial, Math.max(1, pools.length));
    mesh.name = `pizza-melted-cheese-${component.id}`;
    mesh.visible = false;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    const tone = new Color();
    pools.forEach((_, index) => mesh.setColorAt(index, tone.setScalar(0.94 + ((index * 37) % 7) / 100)));
    return { mesh, material: meltMaterial, pools, z };
  }

  private buildTopping(component: PizzaComponentView, visual: IngredientVisual, inner: number, unit: number): Layer {
    const toppingMaterial = this.own(material(0xffffff, visual.shape === 'drizzle' ? 0.15 : 0.55));
    const pieceSize = Math.max(0.018, visual.size * unit);
    const main = new Color(visual.color);
    const accent = new Color(visual.accent);
    const innerUnits = inner / unit;

    const placements = placePieces(component.id || component.name, visual.count, innerUnits * 0.86)
      .map(piece => ({
        x: piece.x * unit,
        y: piece.y * unit,
        z: TOPPING_Z + (visual.shape === 'leaf' ? 0.004 : 0) + piece.index * 0.00015,
        rotation: (piece.rotation * Math.PI) / 180,
        scale: new Vector3(pieceSize, pieceSize, pieceSize).multiplyScalar(piece.scale / 1.3),
        color: main.clone().lerp(accent, (piece.index % 3) * 0.2),
      }));

    if (visual.photo) {
      return this.buildPhotoTopping(component, visual.photo, placements, pieceSize);
    }
    const layer = new PieceLayer(component, pieceGeometry(visual.shape, visual.partial), toppingMaterial, placements);
    layer.object.name = `pizza-topping-${component.id}`;
    return layer;
  }

  // Each piece is the photo of the ingredient, lying on the pizza; the pieces
  // are stacked a hair apart so they never flicker into each other.
  private buildPhotoTopping(
    component: PizzaComponentView,
    photo: string,
    placements: Array<{ x: number; y: number; z: number; rotation: number; scale: Vector3; color: Color }>,
    pieceSize: number,
  ): Layer {
    const photoMaterial = this.own(new MeshStandardMaterial({
      map: photoTexture(photo), roughness: 0.6, alphaTest: 0.5, color: 0xffffff,
    }));
    const white = new Color(0xffffff);
    const decals = placements.map((piece, index) => ({
      ...piece,
      z: TOPPING_Z + index * 0.0003,
      scale: new Vector3(1, 1, 1).multiplyScalar(pieceSize * 1.15 * (piece.scale.x / pieceSize)),
      color: white.clone().multiplyScalar(0.9 + (index % 3) * 0.05),
    }));
    const layer = new PieceLayer(component, photoPiece(), photoMaterial, decals);
    layer.object.name = `pizza-topping-${component.id}`;
    layer.object.castShadow = false;
    return layer;
  }

  // A round steel pan a little wider than the pizza, with a low rolled rim.
  private buildPan(): Group {
    const pan = new Group();
    pan.name = 'pizza-pan';
    const steel = this.own(material(0xb8bcc1, 0.32, 0.85));
    const radius = this.radius * 1.07;
    const base = new Mesh(shared('disc-40', () => flatDisc(40)), steel);
    base.scale.set(radius, radius, PAN_HEIGHT);
    base.position.z = PAN_HEIGHT / 2;
    pan.add(base);
    const rim = new Mesh(shared('pan-rim', () => new TorusGeometry(1, 0.03, 6, 48)), steel);
    rim.scale.set(radius, radius, 0.2);
    rim.position.z = PAN_HEIGHT + 0.002;
    pan.add(rim);
    return pan;
  }

  private buildCharSpots(key: string): InstancedMesh {
    const spotMaterial = this.own(material(0xffffff, 0.85));
    const spots = new InstancedMesh(shared('char-smooth', () => new SphereGeometry(1, 14, 8)), spotMaterial, CHAR_SPOTS);
    spots.name = 'pizza-char-spots';
    const random = seeded(hashOf(`${key}:char`));
    const dark = new Color(0x24130a);
    const brown = new Color(0x6e3c17);
    const tone = new Color();
    for (let index = 0; index < CHAR_SPOTS; index++) {
      this.spotPlaces.push({
        a: random() * Math.PI * 2,
        // Mostly on top of the rim, some on its inner and outer slopes.
        phi: (random() - 0.5) * 1.6,
        size: 0.003 + random() * 0.006,
        long: 1 + random() * 0.8,
      });
      spots.setColorAt(index, tone.copy(dark).lerp(brown, random()));
    }
    spots.visible = false;
    spots.castShadow = false;
    return spots;
  }

  // On the surface of the (puffed) rim tube.
  private layCharSpots(rise: number): void {
    const { radius, tube, centre, half } = this.rim;
    const ring = radius * (1 + 0.025 * rise);
    const across = tube * (1 + 0.025 * rise);
    const up = half * (1 + 0.55 * rise);
    const matrix = new Matrix4();
    const turn = new Quaternion();
    const tilt = new Quaternion();
    const axisZ = new Vector3(0, 0, 1);
    this.spotPlaces.forEach((spot, index) => {
      const r = ring + Math.sin(spot.phi) * across;
      const z = centre + Math.cos(spot.phi) * up;
      turn.setFromAxisAngle(axisZ, spot.a);
      // Tangent to the tube: tilted outwards/inwards with phi.
      tilt.setFromAxisAngle(new Vector3(0, 1, 0), spot.phi);
      matrix.compose(new Vector3(Math.cos(spot.a) * r, Math.sin(spot.a) * r, z), turn.clone().multiply(tilt),
        new Vector3(spot.size, spot.size * spot.long, spot.size * 0.25));
      this.charSpots.setMatrixAt(index, matrix);
    });
    this.charSpots.instanceMatrix.needsUpdate = true;
    this.charSpots.computeBoundingSphere();
  }

  private buildBlisters(key: string, inner: number): InstancedMesh {
    const blisterMaterial = this.own(material(0xffffff, 0.55));
    const blisters = new InstancedMesh(shared('char-smooth', () => new SphereGeometry(1, 14, 8)), blisterMaterial, BLISTERS);
    blisters.name = 'pizza-cheese-blisters';
    const random = seeded(hashOf(`${key}:blisters`));
    const matrix = new Matrix4();
    for (let index = 0; index < BLISTERS; index++) {
      const spot = this.blisterSpots.length > 0 ? this.blisterSpots[index % this.blisterSpots.length] : null;
      const r = spot ? spot.size * 0.8 * Math.sqrt(random()) : inner * 0.9 * Math.sqrt(random());
      const a = random() * Math.PI * 2;
      const size = spot ? 0.003 + random() * 0.006 : 0.003 + random() * 0.007;
      const height = spot ? 0.0125 : 0.004;
      matrix.compose(new Vector3((spot?.x ?? 0) + Math.cos(a) * r, (spot?.y ?? 0) + Math.sin(a) * r,
        PAN_HEIGHT + CHEESE_Z + height),
        new Quaternion(), new Vector3(size, size * (0.7 + random() * 0.5), 0.0015));
      blisters.setMatrixAt(index, matrix);
      // Golden to deep brown, as cheese browns in a wood oven.
      blisters.setColorAt(index, new Color(0xc98a3c).lerp(new Color(0x7a4218), random()));
    }
    blisters.visible = false;
    blisters.castShadow = false;
    return blisters;
  }
}

// Releases the pizzas inside an object that leaves the scene.
export function disposePizzas(root: Object3D): void {
  const models: PizzaModel[] = [];
  root.traverse(object => {
    const model = MODELS.get(object);
    if (model) {
      models.push(model);
    }
  });
  models.forEach(model => model.dispose());
}

// ------------------------------------------------------------- showcase

// The pizza shown on an idle line (no playback): a classic recipe at one of
// the stages of the line. Stage 0 is the crust, 1 adds the sauce, 2 the
// cheese and 3 the toppings.
const SHOWCASE: PizzaComponentView[] = [
  { id: 'showcase-dough', name: 'Massa tradicional', typeCode: 'BASE_DOUGH' },
  { id: 'showcase-sauce', name: 'Molho de tomate', typeCode: 'BASE_SAUCE' },
  { id: 'showcase-cheese', name: 'Mozzarella', typeCode: 'CHEESE' },
  { id: 'showcase-pepperoni', name: 'Pepperoni', typeCode: 'TOPPING' },
  { id: 'showcase-mushrooms', name: 'Cogumelos', typeCode: 'TOPPING' },
  { id: 'showcase-olives', name: 'Azeitonas pretas', typeCode: 'TOPPING' },
  { id: 'showcase-basil', name: 'Manjericão fresco', typeCode: 'TOPPING' },
];

export interface PizzaOptions {
  baked?: boolean;
  seed?: number;
}

export function createPizza(stage: number, options: PizzaOptions = {}): Group {
  const model = new PizzaModel({
    key: `showcase-${options.seed ?? 7 + stage * 31}`,
    doughUnits: 2,
    components: SHOWCASE,
  });
  const layerOfIndex = SHOWCASE.map(component => layerOf(component.typeCode));
  const visibleUpTo = ['dough', 'sauce', 'cheese', 'topping'][Math.min(Math.max(stage, 0), 3)];
  const order = ['dough', 'sauce', 'cheese', 'topping'];

  layerOfIndex.forEach((layer, index) => {
    model.setDeposit(index, order.indexOf(layer) <= order.indexOf(visibleUpTo) ? 1 : 0);
  });
  model.setBake(options.baked ? 1 : 0);
  model.group.name = `pizza-stage-${stage}`;
  return model.group;
}
