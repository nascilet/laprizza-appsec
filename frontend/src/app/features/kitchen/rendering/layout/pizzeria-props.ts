// The things of a pizzeria kitchen, built in code: plates and bowls for the shelves, crates of
// tomatoes, flour sacks, onions and mushrooms for the floor, a frying pan and an onion being chopped on the counter;
// and the olive oil bottles, a Blender model.

import {
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Shape,
  Group,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  BoxGeometry,
  RingGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  Vector3,
  type BufferGeometry,
} from 'three';

import { canvas2d } from '../canvas-2d';
import { loadOliveOil } from './prop-models';
import { seededRandom } from '../../../../shared/math/numeric';

function shaded(geometry: BufferGeometry, material: MeshStandardMaterial): Mesh {
  const result = new Mesh(geometry, material);
  result.castShadow = true;
  result.receiveShadow = true;
  return result;
}

// A solid of revolution around z, from (radius, height) points.
function turned(profile: Array<[number, number]>, material: MeshStandardMaterial, segments = 32): Mesh {
  const result = shaded(new LatheGeometry(profile.map(([r, h]) => new Vector2(r, h)), segments), material);
  result.rotation.x = Math.PI / 2;
  return result;
}

function upright(radiusTop: number, radiusBottom: number, height: number, material: MeshStandardMaterial,
  z = 0, segments = 24): Mesh {
  const result = shaded(new CylinderGeometry(radiusTop, radiusBottom, height, segments), material);
  result.rotation.x = Math.PI / 2;
  result.position.z = z + height / 2;
  return result;
}

function block(w: number, d: number, h: number, material: MeshStandardMaterial, x = 0, y = 0, z = 0): Mesh {
  const result = shaded(new BoxGeometry(w, d, h), material);
  result.position.set(x, y, z + h / 2);
  return result;
}

const material = (color: number, roughness = 0.6, metalness = 0) =>
  new MeshStandardMaterial({ color, roughness, metalness });

const STEEL = material(0xc4c8cc, 0.28, 0.85);
const WOOD = material(0xb98a55, 0.8);

// Olive oil: a 500 ml bottle of Gallo Clássico, the Blender model made from
// the photo of the real one (prop-models.ts); its base on z = 0, its label
// facing -y.
export function oliveOilBottle(): Group {
  const bottle = new Group();
  bottle.name = 'olive-oil-bottle';
  loadOliveOil(bottle);
  return bottle;
}

// Height of the hidden produce under the two visible layers of a full crate.
const CRATE_FILL = 0.085;

// A wooden produce crate: slatted sides, corner posts and a floor, on z = 0.
function produceCrate(width: number, depth: number, height: number): Group {
  const crate = new Group();
  const slat = material(0x8a6038, 0.85);
  crate.add(block(width, depth, 0.015, slat));
  for (const level of [0.02, 0.11]) {
    for (const side of [-1, 1]) {
      crate.add(block(width, 0.012, 0.07, slat, 0, side * (depth / 2 - 0.006), level));
      crate.add(block(0.012, depth, 0.07, slat, side * (width / 2 - 0.006), 0, level));
    }
  }
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      crate.add(block(0.03, 0.03, height, slat, sx * (width / 2 - 0.015), sy * (depth / 2 - 0.015), 0));
    }
  }
  return crate;
}

// The top two layers of round produce in a full crate: one layer and a second
// nestled in its hollows (what is below them is never seen). Each spot is the
// base of a piece of the given radius; floor is the base of the lower layer.
function crateLayers(width: number, depth: number, radius: number, floor: number,
  random: () => number, wall = 0.02): Array<{ x: number; y: number; z: number; scale: number; turn: number }> {
  const across = Math.floor((width - 2 * wall) / (radius * 2));
  const deep = Math.floor((depth - 2 * wall) / (radius * 2));
  const spots = [];
  for (let layer = 0; layer < 2; layer++) {
    for (let i = 0; i < across - layer; i++) {
      for (let j = 0; j < deep - layer; j++) {
        const shift = layer ? radius : 0;
        spots.push({
          x: -width / 2 + wall + radius + i * radius * 2 + shift + (random() - 0.5) * 0.01,
          y: -depth / 2 + wall + radius + j * radius * 2 + shift + (random() - 0.5) * 0.01,
          z: floor + layer * radius * 1.45,
          scale: 0.85 + random() * 0.25,
          turn: random() * Math.PI * 2,
        });
      }
    }
  }
  return spots;
}

// The green calyx of a tomato: a flat five-pointed star, lying on z = 0.
function calyxGeometry(radius: number): BufferGeometry {
  const star = new Shape();
  for (let point = 0; point <= 10; point++) {
    const angle = (point / 10) * Math.PI * 2;
    const r = point % 2 === 0 ? radius : radius * 0.28;
    if (point === 0) {
      star.moveTo(Math.cos(angle) * r, Math.sin(angle) * r);
    } else {
      star.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
    }
  }
  return new ExtrudeGeometry(star, { depth: 0.0025, bevelEnabled: false });
}

// A wooden crate full of ripe tomatoes, each with its green calyx and stem.
export function tomatoCrate(seed = 1): Group {
  const width = 0.5;
  const depth = 0.34;
  const crate = produceCrate(width, depth, 0.2);
  crate.name = 'tomato-crate';

  const radius = 0.038;
  // A tomato is a little wider than tall.
  const squash = 0.84;
  const spots = crateLayers(width, depth, radius, CRATE_FILL + radius * squash, seededRandom(seed));
  const count = spots.length;
  const tomatoes = new InstancedMesh(new SphereGeometry(radius, 20, 14), material(0xffffff, 0.42), count);
  tomatoes.name = 'tomatoes';
  const calyxes = new InstancedMesh(calyxGeometry(radius * 0.55), material(0x3d7a2b, 0.7), count);
  calyxes.name = 'tomato-calyxes';
  const stemGeometry = new CylinderGeometry(0.0028, 0.0038, 0.012, 6).rotateX(Math.PI / 2).translate(0, 0, 0.006);
  const stems = new InstancedMesh(stemGeometry, material(0x4f7d2f, 0.75), count);
  stems.name = 'tomato-stems';

  const reds = [0xc9281b, 0xb82318, 0xd6371f, 0xc02c1d];
  const tint = new Color();
  const matrix = new Matrix4();
  const turn = new Matrix4();
  spots.forEach((spot, index) => {
    tomatoes.setMatrixAt(index, matrix.makeScale(spot.scale, spot.scale, spot.scale * squash)
      .setPosition(spot.x, spot.y, spot.z));
    tomatoes.setColorAt(index, tint.setHex(reds[index % reds.length]));
    // The calyx and stem sit on the top of the tomato, turned at random.
    const top = spot.z + radius * spot.scale * squash - 0.002;
    turn.makeRotationZ(spot.turn).scale(new Vector3(spot.scale, spot.scale, spot.scale)).setPosition(spot.x, spot.y, top);
    calyxes.setMatrixAt(index, turn);
    stems.setMatrixAt(index, turn);
  });
  for (const mesh of [tomatoes, calyxes, stems]) {
    mesh.castShadow = true;
    crate.add(mesh);
  }
  return crate;
}

// An open burlap sack of flour: a slumped, creased sack, its neck rolled down
// into a thick rim and the white flour heaped inside. Sacks are a little
// flatter front to back.
export function flourSack(seed = 1): Group {
  const sack = new Group();
  sack.name = 'flour-sack';
  const tone = [0xc2a77f, 0xb89c74, 0xcbb18a][seed % 3];
  const burlap = new MeshStandardMaterial({ color: tone, roughness: 1, map: weave() });
  const flour = new MeshStandardMaterial({ color: 0xf6f2ea, roughness: 1, side: DoubleSide });
  const random = seededRandom(seed * 3571 + 17);

  const shape = new Group();
  const rimZ = 0.36;
  // Full and heavy at the bottom, slack towards the open neck.
  const body = new LatheGeometry([[0, 0], [0.16, 0], [0.205, 0.03], [0.225, 0.1], [0.218, 0.2], [0.2, 0.29],
    [0.188, 0.34], [0.185, rimZ]].map(([r, h]) => new Vector2(r, h)), 36, 0, Math.PI * 2);
  creaseSack(body, random);
  shape.add(turnedGeometry(body, burlap));
  // The rolled-down neck, uneven like folded cloth.
  const rim = shaded(new TorusGeometry(0.19, 0.03, 10, 36), burlap);
  rim.position.z = rimZ;
  rim.rotation.set((random() - 0.5) * 0.06, (random() - 0.5) * 0.06, random() * Math.PI);
  shape.add(rim);
  // The heap of flour, rising above the rim.
  const heap = turned([[0, rimZ + 0.075], [0.05, rimZ + 0.07], [0.11, rimZ + 0.05], [0.16, rimZ + 0.02],
    [0.19, rimZ + 0.005]], flour, 32);
  heap.name = 'flour';
  shape.add(heap);
  // The scaling is on the group, in kitchen axes: the depth, never the height.
  shape.scale.set(1, 0.82, 1);
  sack.add(shape);
  return sack;
}

// A lathe (around y) stood up on z, like turned().
function turnedGeometry(geometry: LatheGeometry, material: MeshStandardMaterial): Mesh {
  const result = shaded(geometry, material);
  result.rotation.x = Math.PI / 2;
  return result;
}

// Folds and slumps the round lathe of a sack: the radius waves round it and
// along its height, more towards the slack top, so no two sacks are alike.
function creaseSack(geometry: LatheGeometry, random: () => number): void {
  const phase = [random() * 6.28, random() * 6.28, random() * 6.28];
  const position = geometry.attributes['position'];
  const point = new Vector3();
  for (let index = 0; index < position.count; index++) {
    point.fromBufferAttribute(position, index);
    const radius = Math.hypot(point.x, point.z);
    if (radius < 1e-4) {
      continue;
    }
    const angle = Math.atan2(point.z, point.x);
    const height = point.y;
    const slack = Math.min(1, height / 0.36);
    const wave = 1
      + 0.035 * Math.sin(3 * angle + phase[0])
      + 0.025 * slack * Math.sin(7 * angle + height * 18 + phase[1])
      + 0.02 * slack * Math.sin(11 * angle - height * 25 + phase[2]);
    position.setXYZ(index, point.x * wave, height, point.z * wave);
  }
  geometry.computeVertexNormals();
}

// A big, sturdy produce crate (the kind greengrocers deliver in): thick
// boards with gaps between them, a heavy rim, square corner posts and a hand
// hold cut in each end. Centred on the origin, on z = 0.
const STURDY_CRATE = { width: 0.6, depth: 0.42, height: 0.3, board: 0.024 };

function sturdyCrate(): Group {
  const { width, depth, height, board } = STURDY_CRATE;
  const crate = new Group();
  const wood = new MeshStandardMaterial({ color: 0xa8784a, roughness: 0.85, map: woodGrain() });
  const dark = material(0x1c140d, 0.9);
  // The floor, under the produce.
  crate.add(block(width - 0.01, depth - 0.01, 0.02, wood));
  // Three boards up each side, with gaps, the top one a heavy rim.
  for (const [z, h] of [[0.03, 0.075], [0.12, 0.075], [height - 0.07, 0.07]]) {
    for (const side of [-1, 1]) {
      crate.add(block(width, board, h, wood, 0, side * (depth / 2 - board / 2), z));
      crate.add(block(board, depth, h, wood, side * (width / 2 - board / 2), 0, z));
    }
  }
  // Square posts in the corners, the full height.
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      crate.add(block(0.05, 0.05, height, wood, sx * (width / 2 - 0.025), sy * (depth / 2 - 0.025), 0));
    }
  }
  // A hand hold through the top board of each end.
  for (const side of [-1, 1]) {
    crate.add(block(board + 0.004, 0.11, 0.028, dark, side * (width / 2 - board / 2), 0, height - 0.05));
  }
  return crate;
}

// A soft wood grain (null outside a browser).
let grainTexture: CanvasTexture | null | undefined;
function woodGrain(): CanvasTexture | null {
  if (grainTexture !== undefined) {
    return grainTexture;
  }
  grainTexture = null;
  const context = canvas2d(128, 32);
  if (!context) {
    return null;
  }
  context.fillStyle = '#d8c3a8';
  context.fillRect(0, 0, 128, 32);
  const random = seededRandom(91);
  for (let line = 0; line < 22; line++) {
    context.strokeStyle = `rgba(90,60,30,${0.12 + random() * 0.18})`;
    context.lineWidth = 0.6 + random() * 1.2;
    const y = random() * 32;
    context.beginPath();
    context.moveTo(0, y);
    context.bezierCurveTo(40, y + (random() - 0.5) * 6, 90, y + (random() - 0.5) * 6, 128, y);
    context.stroke();
  }
  grainTexture = new CanvasTexture(context.canvas);
  grainTexture.wrapS = grainTexture.wrapT = RepeatWrapping;
  grainTexture.colorSpace = SRGBColorSpace;
  return grainTexture;
}

// The papery skin of an onion, wrapped round its lathe (u round it, v from
// the root up to the neck): fine veins from root to neck, a darker dry neck
// and the root scar. Light, so each onion is tinted by its instance colour.
let onionSkinTexture: CanvasTexture | null | undefined;
function onionSkin(): CanvasTexture | null {
  if (onionSkinTexture !== undefined) {
    return onionSkinTexture;
  }
  onionSkinTexture = null;
  const context = canvas2d(128, 128);
  if (!context) {
    return null;
  }
  context.fillStyle = '#f2e6d4';
  context.fillRect(0, 0, 128, 128);
  const random = seededRandom(57);
  for (let vein = 0; vein < 46; vein++) {
    const x = random() * 128;
    context.strokeStyle = random() < 0.5 ? `rgba(110,60,20,${0.15 + random() * 0.25})` : 'rgba(255,240,215,0.35)';
    context.lineWidth = 0.5 + random() * 1.5;
    context.beginPath();
    context.moveTo(x, 128);
    context.quadraticCurveTo(x + (random() - 0.5) * 10, 64, x + (random() - 0.5) * 6, 0);
    context.stroke();
  }
  // Canvas y runs down while the lathe v runs up: the top rows are the neck.
  const neck = context.createLinearGradient(0, 0, 0, 34);
  neck.addColorStop(0, 'rgba(70,40,15,0.75)');
  neck.addColorStop(1, 'rgba(70,40,15,0)');
  context.fillStyle = neck;
  context.fillRect(0, 0, 128, 34);
  const root = context.createLinearGradient(0, 128, 0, 112);
  root.addColorStop(0, 'rgba(60,45,30,0.9)');
  root.addColorStop(1, 'rgba(60,45,30,0)');
  context.fillStyle = root;
  context.fillRect(0, 112, 128, 16);
  onionSkinTexture = new CanvasTexture(context.canvas);
  onionSkinTexture.colorSpace = SRGBColorSpace;
  return onionSkinTexture;
}

// An onion bulb of the given radius, upright on z = 0: round and a little
// flattened, drawn up into a dry, thin neck.
function onionGeometry(radius: number): BufferGeometry {
  const profile: Array<[number, number]> = [[0, 0], [0.3, 0.02], [0.75, 0.16], [0.98, 0.45], [1, 0.62],
    [0.88, 0.92], [0.6, 1.16], [0.3, 1.32], [0.13, 1.45], [0.08, 1.62], [0.05, 1.78], [0, 1.82]];
  return new LatheGeometry(profile.map(([r, h]) => new Vector2(r * radius, h * radius)), 22).rotateX(Math.PI / 2);
}

// A mushroom of the given cap radius, upright on z = 0: a stout stem under a
// round cap whose edge curls in, and the gills under the cap. Returned as
// three geometries (cap, gills, stem) to colour them apart.
function mushroomGeometries(radius: number): [BufferGeometry, BufferGeometry, BufferGeometry] {
  const stemHeight = radius * 0.9;
  const base = stemHeight * 0.85;
  const cap = new LatheGeometry([[0.74, 0.02], [0.9, 0.06], [0.99, 0.2], [0.97, 0.42], [0.85, 0.62], [0.62, 0.78],
    [0.32, 0.88], [0, 0.91]].map(([r, h]) => new Vector2(r * radius, h * radius)), 20)
    .rotateX(Math.PI / 2).translate(0, 0, base);
  // The gills: a ring under the cap, facing down.
  const gills = new RingGeometry(radius * 0.3, radius * 0.76, 20).rotateX(Math.PI)
    .translate(0, 0, base + radius * 0.03);
  const stem = new CylinderGeometry(radius * 0.36, radius * 0.42, stemHeight, 12)
    .rotateX(Math.PI / 2).translate(0, 0, stemHeight / 2);
  return [cap, gills, stem];
}

// A sturdy crate full of produce, the pieces drawn by the given geometries,
// each tinted from its list of colours and lying any way up.
function filledCrate(name: string, piece: string, geometries: BufferGeometry[], tints: number[][], radius: number,
  materials: MeshStandardMaterial[], random: () => number): Group {
  const { width, depth, height, board } = STURDY_CRATE;
  const crate = sturdyCrate();
  crate.name = name;
  // Heaped to just under the rim.
  const spots = crateLayers(width, depth, radius, height - 0.03 - radius * 2.6, random, board + 0.004);
  const meshes = geometries.map((geometry, part) => {
    const mesh = new InstancedMesh(geometry, materials[part], spots.length);
    mesh.name = part === 0 ? piece : `${piece}-${part}`;
    mesh.castShadow = true;
    crate.add(mesh);
    return mesh;
  });
  const matrix = new Matrix4();
  const tilt = new Matrix4();
  const tint = new Color();
  spots.forEach((spot, index) => {
    tilt.makeRotationX((random() - 0.5) * 1.4);
    matrix.makeRotationZ(spot.turn).multiply(tilt)
      .scale(new Vector3(spot.scale, spot.scale, spot.scale)).setPosition(spot.x, spot.y, spot.z);
    meshes.forEach((mesh, part) => {
      mesh.setMatrixAt(index, matrix);
      mesh.setColorAt(index, tint.setHex(tints[part][index % tints[part].length]));
    });
  });
  return crate;
}

// Crates of onions and mushrooms in a row on the floor, as many as the kinds
// given (onions, red onions, mushrooms, mushrooms by default), centred on the
// origin along x.
export function produceCrates(seed = 1, kinds: Array<'onions' | 'redOnions' | 'mushrooms'> = ['onions', 'redOnions',
  'mushrooms', 'mushrooms']): Group {
  const row = new Group();
  row.name = 'produce-crates';
  const random = seededRandom(seed * 4211);
  const pitch = STURDY_CRATE.width + 0.01;
  const onion = onionGeometry(0.037);
  const onionSkinMaterial = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, map: onionSkin() });
  const [cap, gills, stem] = mushroomGeometries(0.026);
  const capMaterial = material(0xffffff, 0.75);
  const gillMaterial = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, side: DoubleSide });
  const stemMaterial = material(0xffffff, 0.8);
  kinds.forEach((kind, index) => {
    const crate = kind !== 'mushrooms'
      ? filledCrate('onion-crate', 'onions', [onion], kind === 'onions'
        ? [[0xb88c5e, 0xa67a4c, 0xc49a6a, 0x9a6c42, 0xb38455]]
        : [[0x7a2c42, 0x6a2438, 0x8c3a50, 0x5e2032]], 0.037, [onionSkinMaterial], random)
      // One crate of white button mushrooms (pink-brown gills), the next of
      // brown chestnut ones (dark gills).
      : filledCrate('mushroom-crate', 'mushrooms', [cap, gills, stem],
        index % 2 === 0
          ? [[0xf1ebe0, 0xe8dfd0, 0xf6f1e8], [0xc9a993], [0xf0e9dd]]
          : [[0x8e6a48, 0x7c5b3c, 0x9b7853], [0x4b3627], [0xe6dccb]],
        0.026, [capMaterial, gillMaterial, stemMaterial], random);
    crate.position.x = (index - (kinds.length - 1) / 2) * pitch;
    crate.rotation.z = (random() - 0.5) * 0.04;
    row.add(crate);
  });
  return row;
}

// A coarse weave for the burlap (null outside a browser).
let weaveTexture: CanvasTexture | null | undefined;
function weave(): CanvasTexture | null {
  if (weaveTexture !== undefined) {
    return weaveTexture;
  }
  weaveTexture = null;
  const context = canvas2d(64);
  if (!context) {
    return null;
  }
  context.fillStyle = '#d8d0c4';
  context.fillRect(0, 0, 64, 64);
  context.fillStyle = 'rgba(80,64,48,0.22)';
  for (let i = 0; i < 64; i += 4) {
    context.fillRect(i, 0, 1.5, 64);
    context.fillRect(0, i + 2, 64, 1.5);
  }
  weaveTexture = new CanvasTexture(context.canvas);
  weaveTexture.wrapS = weaveTexture.wrapT = RepeatWrapping;
  weaveTexture.repeat.set(14, 8);
  weaveTexture.colorSpace = SRGBColorSpace;
  return weaveTexture;
}

// A long wooden wall shelf (a plank fixed to the wall, no brackets).
export function wallShelf(length: number, depth = 0.3): Group {
  const shelf = new Group();
  shelf.name = 'wall-shelf';
  const plank = material(0x9a6a3e, 0.75);
  shelf.add(block(length, depth, 0.035, plank));
  return shelf;
}

// A chef's knife lying flat: steel blade, black handle and rivets.
export function chefsKnife(): Group {
  const knife = new Group();
  knife.name = 'chefs-knife';
  const blade = new Shape();
  blade.moveTo(0, 0);
  blade.lineTo(0.2, 0.004);
  blade.quadraticCurveTo(0.23, 0.01, 0.21, 0.03);
  blade.lineTo(0, 0.045);
  blade.closePath();
  const steel = shaded(new ExtrudeGeometry(blade, { depth: 0.002, bevelEnabled: false }), material(0xd5d9dc, 0.2, 0.9));
  steel.position.set(0, -0.022, 0.002);
  knife.add(steel);
  knife.add(block(0.12, 0.024, 0.018, material(0x161616, 0.5), -0.06, 0, 0));
  for (const x of [-0.03, -0.09]) {
    knife.add(upright(0.003, 0.003, 0.019, STEEL, 0.0005, 8));
    knife.children[knife.children.length - 1].position.x = x;
  }
  return knife;
}

// An onion being chopped: half an onion cut side down, a pile of chopped
// onion and a few rings, on z = 0.
export function choppedOnion(seed = 1): Group {
  const onion = new Group();
  onion.name = 'onion-being-chopped';
  const skin = material(0xb76a35, 0.6);
  const flesh = material(0xf1e9da, 0.45);
  // The uncut half: a dome of skin on its flat white face.
  const half = shaded(new SphereGeometry(0.042, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), skin);
  half.rotation.x = Math.PI / 2;
  half.scale.set(1, 0.85, 1);
  half.position.set(-0.03, 0, 0.003);
  onion.add(half);
  const face = upright(0.041, 0.041, 0.003, flesh, 0);
  face.position.x = -0.03;
  onion.add(face);
  // The cut slices standing on edge, then the diced pile.
  for (let index = 0; index < 4; index++) {
    const slice = shaded(new CylinderGeometry(0.04 - index * 0.002, 0.04 - index * 0.002, 0.005, 20, 1, false, 0, Math.PI),
      flesh);
    slice.rotation.set(0, 0, Math.PI / 2);
    slice.position.set(0.02 + index * 0.008, 0, 0);
    slice.scale.set(1, 1, 0.85);
    onion.add(slice);
  }
  const random = seededRandom(seed * 7907);
  const dice = new InstancedMesh(new BoxGeometry(0.009, 0.008, 0.005), flesh, 60);
  dice.name = 'diced-onion';
  const matrix = new Matrix4();
  for (let index = 0; index < 60; index++) {
    const r = Math.sqrt(random()) * 0.045;
    const a = random() * Math.PI * 2;
    const z = 0.003 + (1 - r / 0.045) * 0.014 * random();
    matrix.makeRotationZ(random() * Math.PI).setPosition(0.1 + Math.cos(a) * r, Math.sin(a) * r * 0.8, z);
    dice.setMatrixAt(index, matrix);
  }
  dice.castShadow = true;
  onion.add(dice);
  return onion;
}

export function woodenBoard(): Group {
  const board = new Group();
  board.name = 'cutting-board';
  board.add(block(0.42, 0.28, 0.025, WOOD));
  return board;
}

