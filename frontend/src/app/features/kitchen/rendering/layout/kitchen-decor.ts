import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  TorusGeometry,
} from 'three';

import { chefsKnife, choppedOnion, flourSack, oliveOilBottle, produceCrates, tomatoCrate, wallShelf, woodenBoard } from './pizzeria-props';
import { bowlStack, fryingPan, plateStack, stockPot } from './tableware';
import { BASIN_DEPTH, sinkBasins } from '../equipment/sink-basins';
import { DISH_RACK_MODEL, POT_RACK_MODEL, loadPizzaBoxes, loadProp } from './prop-models';
import { KITCHEN_WALL_THICKNESS } from './kitchen-walls';
import type {
  EquipmentDimensions,
  KitchenConfiguration,
  KitchenEquipment,
  KitchenPlacement,
} from '../../models/kitchen-config.model';

const steel = new MeshStandardMaterial({ color: 0xc9ced2, metalness: 0.75, roughness: 0.3 });
const shelfWood = new MeshStandardMaterial({ color: 0x9a6a3e, metalness: 0, roughness: 0.75 });
const darkSteel = new MeshStandardMaterial({ color: 0x3b4045, metalness: 0.6, roughness: 0.45 });
const wood = new MeshStandardMaterial({ color: 0xc49a62, metalness: 0, roughness: 0.75 });
// Inside the sink basins: lighter brushed steel, so the floor and the drain
// show.
const basinSteel = new MeshStandardMaterial({ color: 0xb9bec2, metalness: 0.55, roughness: 0.32 });
function mesh(geometry: BoxGeometry | CylinderGeometry | TorusGeometry | LatheGeometry, material: MeshStandardMaterial): Mesh {
  const result = new Mesh(geometry, material);
  result.castShadow = true;
  result.receiveShadow = true;
  return result;
}

function box(w: number, d: number, h: number, material: MeshStandardMaterial, x: number, y: number, z: number): Mesh {
  const result = mesh(new BoxGeometry(w, d, h), material);
  result.position.set(x, y, z + h / 2);
  return result;
}

function cylinder(radiusTop: number, radiusBottom: number, h: number, material: MeshStandardMaterial, x: number, y: number, z: number): Mesh {
  const result = mesh(new CylinderGeometry(radiusTop, radiusBottom, h, 20), material);
  // Rotate Three.js cylinders from Y-up to the kitchen's Z-up axis.
  result.rotation.x = Math.PI / 2;
  result.position.set(x, y, z + h / 2);
  return result;
}

function createPlacedDecor(name: string, { position, rotation, scale }: KitchenPlacement): Group {
  const group = new Group();
  group.name = name;
  group.position.set(position.x, position.y, position.z);
  group.rotation.set(rotation.x, rotation.y, rotation.z);
  group.scale.set(scale.x, scale.y, scale.z);
  return group;
}

function addPantryShelves(root: Group, placement: KitchenPlacement, counterWidth: number): void {
  const shelves = createPlacedDecor('pantry-shelves', placement);
  const length = counterWidth * 0.8;
  const shelfDepth = 0.28;
  const levels = [0.03, 0.48];

  levels.forEach((z, level) => {
    shelves.add(box(length, shelfDepth, 0.035, shelfWood, 0, 0, z));


    // Only tableware and olive oil: plates, small bowls, bottles of olive oil.
    const put = (item: Object3D, x: number) => {
      item.position.set(x, 0, z + 0.035);
      shelves.add(item);
    };
    const span = length / 2 - 0.2;
    if (level === 0) {
      [0, 0.3, 0.6].forEach(dx => put(plateStack(10, 0.12), -span + dx));
      [0, 0.22].forEach(dx => put(bowlStack(4, 0.075), -span + 0.95 + dx));
      [0, 0.085, 0.17, 0.255].forEach(dx => put(oliveOilBottle(), span - 0.85 + dx));
      [0, 0.3].forEach(dx => put(plateStack(8, 0.105, 0x24463a), span - 0.35 + dx));
    } else {
      [0, 0.3, 0.6].forEach(dx => put(plateStack(9, 0.12, 0x24463a), -span + dx));
      [0, 0.2, 0.4].forEach(dx => put(bowlStack(3, 0.07, 0x8d8a84), -span + 0.95 + dx));
      [0, 0.085, 0.17].forEach(dx => put(oliveOilBottle(), span - 0.75 + dx));
      put(bowlStack(4, 0.075), span - 0.25);
      put(plateStack(10, 0.12), span);
    }
  });

  root.add(shelves);
}


// A basin of the sink, under the hole of the counter top: four walls down to
// the floor, the drain and its strainer (z = 0 is the top of the counter).
function createSinkBowl(bowlWidth: number, bowlDepth: number, x: number, y: number): Group {
  const bowl = new Group();
  bowl.name = 'sink-basin';
  const wall = 0.004;
  const floor = -BASIN_DEPTH;
  for (const side of [-1, 1]) {
    bowl.add(box(bowlWidth, wall, BASIN_DEPTH, basinSteel, x, y + side * (bowlDepth / 2 - wall / 2), floor));
    bowl.add(box(wall, bowlDepth, BASIN_DEPTH, basinSteel, x + side * (bowlWidth / 2 - wall / 2), y, floor));
  }
  bowl.add(box(bowlWidth, bowlDepth, wall, basinSteel, x, y, floor));
  bowl.add(cylinder(0.045, 0.045, 0.003, darkSteel, x, y, floor + wall));
  bowl.add(cylinder(0.032, 0.032, 0.004, steel, x, y, floor + wall + 0.001));
  return bowl;
}

function addSink(
  root: Group,
  placement: KitchenPlacement,
  { width, depth }: Pick<EquipmentDimensions, 'width' | 'depth'>,
): void {
  const sink = createPlacedDecor('sink', placement);
  const basins = sinkBasins(width, depth);
  basins.forEach(basin => sink.add(createSinkBowl(basin.width, basin.depth, basin.x, basin.y)));

  sink.add(box(width, 0.03, 0.2, steel, 0, depth / 2 - 0.015, 0));

  // One swivel tap over the first basin.
  const faucetX = basins[0]?.x ?? 0;
  const faucetY = depth / 2 - 0.08;
  const columnHeight = 0.62;
  sink.add(cylinder(0.035, 0.04, 0.05, steel, faucetX, faucetY, 0));
  sink.add(cylinder(0.018, 0.018, columnHeight, steel, faucetX, faucetY, 0));

  const arcRadius = 0.16;
  const spout = mesh(new TorusGeometry(arcRadius, 0.015, 10, 24, Math.PI), steel);
  spout.rotation.set(Math.PI / 2, Math.PI / 2, 0);
  spout.position.set(faucetX, faucetY - arcRadius, columnHeight);
  sink.add(spout);

  const sprayTop = columnHeight - 0.02;
  sink.add(cylinder(0.012, 0.012, 0.22, steel, faucetX, faucetY - arcRadius * 2, sprayTop - 0.22));
  sink.add(cylinder(0.03, 0.022, 0.07, steel, faucetX, faucetY - arcRadius * 2, sprayTop - 0.29));

  const arm = mesh(new CylinderGeometry(0.012, 0.012, 0.24, 12), steel);
  arm.rotation.z = Math.PI / 2;
  arm.position.set(faucetX + 0.12, faucetY - 0.04, 0.3);
  sink.add(arm);

  // The three-tier dish rack (Blender) on the free end of the counter, by the
  // dishwasher, against the back.
  const last = basins[basins.length - 1];
  const free = width / 2 - (last ? last.x + last.width / 2 : -width / 2);
  if (free > DISH_RACK.width + 0.15) {
    const rack = new Group();
    rack.name = 'dish-rack';
    rack.position.set(width / 2 - 0.12 - DISH_RACK.width / 2, depth / 2 - 0.06 - DISH_RACK.depth / 2, 0);
    loadProp(rack, DISH_RACK_MODEL);
    sink.add(rack);
  }

  root.add(sink);
}

// The pizza boxes, on two long wooden shelves against the wall nearest the
// placement (where the configuration once had a plate rack). They run from a
// door or window of that wall (a hand's width clear of it) towards the
// corner; when that wall has no room for SHELF_LENGTH, they turn the corner
// (an L) and go on along the next wall up to its own door or window.
function addSupplies(root: Group, placement: KitchenPlacement, config: KitchenConfiguration): void {
  const supplies = new Group();
  supplies.name = 'pizzeria-supplies';
  const walls = roomWalls(config);
  const { x, y } = placement.position;
  const wall = walls.reduce((best, item) => (item.distance(x, y) < best.distance(x, y) ? item : best), walls[0]);
  const run = wall.freeAround(wall.along(x, y));

  const stacks: Array<{ holder: Group; count: number }> = [];
  if (run.high - run.low >= SHELF_LENGTH || (run.lowStop === 'opening') === (run.highStop === 'opening')) {
    // One straight run, against its door or window if it has one.
    const length = Math.min(SHELF_LENGTH, run.high - run.low);
    const at = run.lowStop === 'opening' ? run.low : run.highStop === 'opening' ? run.high - length
      : Math.min(run.high - length, Math.max(run.low, wall.along(x, y) - length / 2));
    addBoxShelves(supplies, stacks, wall, at, at + length);
  } else {
    // Up to the corner, then round it.
    const end = run.lowStop === 'corner' ? -1 : 1;
    addBoxShelves(supplies, stacks, wall, run.low, run.high);
    const next = walls.find(item => item.side === wall.cornerWall(end))!;
    const corner = next.along(wall.cornerPoint(end).x, wall.cornerPoint(end).y);
    const away = corner < 0 ? 1 : -1;
    const start = corner + away * (WALL_GAP + SHELF_DEPTH);
    const arm = next.freeAround(start + away * 0.01);
    const stop = away > 0 ? arm.high : arm.low;
    if (Math.abs(stop - start) >= MIN_ARM) {
      addBoxShelves(supplies, stacks, next, Math.min(start, stop), Math.max(start, stop));
    }
  }
  loadPizzaBoxes(stacks);
  root.add(supplies);
}

// Two shelves of pizza boxes along `wall`, from `from` to `to` (along it).
function addBoxShelves(supplies: Group, stacks: Array<{ holder: Group; count: number }>, wall: RoomWall,
  from: number, to: number): void {
  const length = to - from;
  const middle = (from + to) / 2;
  const centre = wall.point(middle, WALL_GAP + SHELF_DEPTH / 2);
  const perShelf = Math.floor((length - 0.1) / BOX_PITCH);
  [1.45, 1.95].forEach((z, row) => {
    const shelf = wallShelf(length, SHELF_DEPTH);
    shelf.position.set(centre.x, centre.y, z);
    shelf.rotation.z = Math.atan2(wall.axis.y, wall.axis.x);
    supplies.add(shelf);
    for (let index = 0; index < perShelf; index++) {
      const holder = new Group();
      holder.name = 'pizza-boxes';
      const at = wall.point(middle - ((perShelf - 1) * BOX_PITCH) / 2 + index * BOX_PITCH, WALL_GAP + SHELF_DEPTH / 2);
      holder.position.set(at.x, at.y, z + 0.035);
      // The printed front edge (the model's -y) towards the room.
      holder.rotation.z = Math.atan2(wall.inward.x, -wall.inward.y);
      supplies.add(holder);
      stacks.push({ holder, count: 8 + ((stacks.length + row) % 3) });
    }
  });
}

type WallSide = 'back' | 'front' | 'left' | 'right';

interface FreeRun {
  low: number;
  high: number;
  lowStop: 'corner' | 'opening';
  highStop: 'corner' | 'opening';
}

interface RoomWall {
  side: WallSide;
  // Along the wall, in the direction its openings' offsets are measured.
  axis: { x: number; y: number };
  inward: { x: number; y: number };
  distance(x: number, y: number): number;
  along(x: number, y: number): number;
  // A point `out` metres into the room from the inner face of the wall.
  point(along: number, out: number): { x: number; y: number };
  // The free stretch of the wall around `along`, between its corners and its
  // doors and windows (a hand's width clear of them).
  freeAround(along: number): FreeRun;
  cornerWall(end: -1 | 1): WallSide;
  cornerPoint(end: -1 | 1): { x: number; y: number };
}

// The four walls of the room (their inner faces), with their openings.
function roomWalls(config: KitchenConfiguration): RoomWall[] {
  const { width, depth } = config.dimensions;
  const sides: Array<{ side: WallSide; axis: { x: number; y: number }; inward: { x: number; y: number };
    half: number; offset: number; corners: [WallSide, WallSide] }> = [
    { side: 'back', axis: { x: 1, y: 0 }, inward: { x: 0, y: -1 }, half: width / 2, offset: depth / 2, corners: ['left', 'right'] },
    { side: 'front', axis: { x: 1, y: 0 }, inward: { x: 0, y: 1 }, half: width / 2, offset: depth / 2, corners: ['left', 'right'] },
    { side: 'right', axis: { x: 0, y: 1 }, inward: { x: -1, y: 0 }, half: depth / 2, offset: width / 2, corners: ['front', 'back'] },
    { side: 'left', axis: { x: 0, y: -1 }, inward: { x: 1, y: 0 }, half: depth / 2, offset: width / 2, corners: ['back', 'front'] },
  ];
  return sides.map(({ side, axis, inward, half, offset, corners }) => {
    const face = offset - KITCHEN_WALL_THICKNESS;
    const point = (along: number, out: number) => ({
      x: axis.x * along + inward.x * (out - face),
      y: axis.y * along + inward.y * (out - face),
    });
    const openings = (config.environment?.walls?.[side]?.openings ?? [])
      .map(opening => [opening.offset - opening.width / 2 - OPENING_GAP, opening.offset + opening.width / 2 + OPENING_GAP])
      .sort((a, b) => a[0] - b[0]);
    // Between the inner faces of the walls at its ends.
    const inner = half - KITCHEN_WALL_THICKNESS;
    return {
      side, axis, inward,
      distance: (x, y) => face - (-inward.x * x - inward.y * y),
      along: (x, y) => axis.x * x + axis.y * y,
      point,
      freeAround(along) {
        const run: FreeRun = { low: -inner + WALL_GAP, high: inner - WALL_GAP, lowStop: 'corner', highStop: 'corner' };
        for (const [from, to] of openings) {
          if (to <= along && to > run.low) {
            run.low = to;
            run.lowStop = 'opening';
          } else if (from >= along && from < run.high) {
            run.high = from;
            run.highStop = 'opening';
          }
        }
        return run;
      },
      cornerWall: end => corners[end < 0 ? 0 : 1],
      cornerPoint: end => point(end * inner, 0),
    };
  });
}

// On the counter beside the stoves (where the configuration once had the
// ingredient station): a pot, a frying pan, a board with an onion being
// chopped and its knife, and small bowls.
function addCookware(root: Group, placement: KitchenPlacement, width: number): void {
  const cookware = createPlacedDecor('counter-cookware', placement);
  const pot = stockPot(0.16, 0.24);
  pot.position.set(-0.4 * width, 0.05, 0);
  cookware.add(pot);
  const pan = fryingPan(0.15);
  pan.position.set(-0.2 * width, 0.02, 0);
  pan.rotation.z = -0.5 - Math.PI / 2;
  cookware.add(pan);
  const board = woodenBoard();
  board.position.set(0.08 * width, -0.05, 0);
  cookware.add(board);
  const onion = choppedOnion(3);
  onion.position.set(0.08 * width - 0.06, -0.04, 0.025);
  cookware.add(onion);
  const knife = chefsKnife();
  knife.position.set(0.08 * width + 0.02, -0.13, 0.025);
  knife.rotation.z = 0.12;
  cookware.add(knife);
  const bowls = bowlStack(2, 0.09);
  bowls.position.set(0.36 * width, 0.05, 0);
  cookware.add(bowls);
  root.add(cookware);
}

// The rack of pots, pans and big bowls stands against the wall beside the
// stoves, at the end of their row with room for it (the end away from the
// back counter first); with no room there, beside the dishwasher.
const COOKING = new Set(['griddle', 'grill', 'deep-fryer', 'stove', 'oven-range']);
// The Blender model, in real metres (its tallest pots rise above the frame).
const RACK_WIDTH = 1.8;
// The dish rack model with its cutlery caddy (metres).
const DISH_RACK = { width: 0.8, depth: 0.32 };
// The pizza box shelves: long and deep enough for the boxes (0.36 m); off
// the wall by a finger, a hand's width clear of doors and windows, and an
// arm round a corner only if at least this long.
const SHELF_LENGTH = 4.6;
const SHELF_DEPTH = 0.5;
const BOX_PITCH = 0.4;
const WALL_GAP = 0.02;
const OPENING_GAP = 0.1;
const MIN_ARM = 0.9;
const RACK_DEPTH = 0.55;
// Room left between the stoves and the rack, so the cook can pass.
const RACK_GAP = 0.35;
// Beside the dishwasher it stands close, like the next unit of the row.
const DISHWASHER_GAP = 0.05;

function addPotRack(root: Group, config: KitchenConfiguration): void {
  const cooking = config.equipment.filter(item => COOKING.has(item.type));
  if (cooking.length > 0 && placePotRack(root, config, cooking, RACK_GAP)) {
    return;
  }
  // No room by the stoves (configuration B): beside the dishwasher.
  const dishwasher = config.equipment.filter(item => item.type === 'dishwasher');
  if (dishwasher.length > 0) {
    placePotRack(root, config, dishwasher, DISHWASHER_GAP, true);
  }
}

// Stands the rack against the wall at an end of `row` (equipment side by
// side, turned the same way), `gap` from it, clear of the rest; with
// `intoCorner`, slid on along the wall into the corner. False when neither
// end has room.
function placePotRack(root: Group, config: KitchenConfiguration, row: KitchenEquipment[], gap: number,
  intoCorner = false): boolean {
  const angle = row[0].rotation.z;
  const along = { x: Math.cos(angle), y: Math.sin(angle) };
  const back = { x: -Math.sin(angle), y: Math.cos(angle) };
  const project = (x: number, y: number) => x * along.x + y * along.y;
  const lows = row.map(item => project(item.position.x, item.position.y) - (item.dimensions.width * item.scale.x) / 2);
  const highs = row.map(item => project(item.position.x, item.position.y) + (item.dimensions.width * item.scale.x) / 2);
  const depth = Math.max(...row.map(item => item.dimensions.depth * item.scale.y));
  const first = row[0];
  // A point of the row's centre line, and its offset across.
  const across = first.position.x * back.x + first.position.y * back.y + (depth - RACK_DEPTH) / 2;
  const counter = config.equipment.find(item => item.id === 'back-prep-counter');
  const ends = [Math.min(...lows), Math.max(...highs)].map((end, index) => ({ end, out: index === 0 ? -1 : 1 }));
  if (counter) {
    const at = project(counter.position.x, counter.position.y);
    ends.sort((a, b) => Math.abs(b.end - at) - Math.abs(a.end - at));
  }
  const others = config.equipment.filter(item => !row.includes(item) && item.type !== 'exhaust-hood');
  // How far along the row the room goes (to the inner face of the end wall).
  const reach = Math.min(
    Math.abs(along.x) > 1e-6 ? (config.dimensions.width / 2 - KITCHEN_WALL_THICKNESS) / Math.abs(along.x) : Infinity,
    Math.abs(along.y) > 1e-6 ? (config.dimensions.depth / 2 - KITCHEN_WALL_THICKNESS) / Math.abs(along.y) : Infinity);
  for (const { end, out } of ends) {
    for (const width of [RACK_WIDTH, 1.5, 1.2]) {
      const beside = end + out * (gap + width / 2);
      const corner = out * (reach - WALL_GAP - width / 2);
      const middle = intoCorner && out * (corner - beside) > 0 ? corner : beside;
      const x = middle * along.x + across * back.x;
      const y = middle * along.y + across * back.y;
      const halfX = Math.abs(along.x) * width / 2 + Math.abs(back.x) * RACK_DEPTH / 2;
      const halfY = Math.abs(along.y) * width / 2 + Math.abs(back.y) * RACK_DEPTH / 2;
      const inside = Math.abs(x) + halfX <= config.dimensions.width / 2 && Math.abs(y) + halfY <= config.dimensions.depth / 2;
      const clear = others.every(item => !overlaps(item, x, y, halfX, halfY));
      if (inside && clear) {
        const rack = new Group();
        rack.name = 'pot-rack';
        rack.userData = { width, gap };
        rack.position.set(x, y, 0);
        loadPotRack(rack, width);
        rack.rotation.z = angle;
        root.add(rack);
        return true;
      }
    }
  }
  return false;
}

// At its real size; a narrower spot gets it scaled down evenly.
function loadPotRack(rack: Group, width: number): void {
  loadProp(rack, POT_RACK_MODEL, width / RACK_WIDTH);
}

function overlaps(item: KitchenEquipment, x: number, y: number, halfX: number, halfY: number): boolean {
  const turned = Math.abs(Math.sin(item.rotation.z)) > 0.7;
  const w = item.dimensions.width * item.scale.x;
  const d = item.dimensions.depth * item.scale.y;
  const ix = (turned ? d : w) / 2;
  const iy = (turned ? w : d) / 2;
  return Math.abs(item.position.x - x) < ix + halfX && Math.abs(item.position.y - y) < iy + halfY;
}

// Under the dough table: burlap sacks of flour and crates of tomatoes.
function addUnderTable(root: Group, placement: KitchenPlacement, tableWidth: number): void {
  const store = createPlacedDecor('under-table-supplies', placement);
  const half = tableWidth / 2;
  [-half + 0.3, -half + 0.72].forEach((x, index) => {
    const sack = flourSack(index);
    sack.position.set(x, 0, 0);
    sack.rotation.z = index * 0.5;
    store.add(sack);
  });
  for (let index = 0; index < 3 && -half + 1.3 + index * 0.55 < half - 0.25; index++) {
    const crate = tomatoCrate(index + 1);
    crate.position.set(-half + 1.3 + index * 0.55, 0, 0);
    crate.rotation.z = (index - 1) * 0.04;
    store.add(crate);
  }
  root.add(store);
}

// Crates of onions and mushrooms in a row on the floor.
function addProduceCrates(root: Group, placement: KitchenPlacement): void {
  const store = createPlacedDecor('produce-store', placement);
  store.add(produceCrates());
  root.add(store);
}

function addPizzaPeel(root: Group, placement: KitchenPlacement): void {
  const peel = createPlacedDecor('pizza-peel', placement);
  peel.add(cylinder(0.22, 0.22, 0.018, wood, 0, 0, 0));
  peel.add(box(0.3, 0.055, 0.016, wood, 0.34, 0, 0));
  root.add(peel);
}

export function createKitchenDecor(config: KitchenConfiguration): Group {
  const placement = config.environment.decor;
  const ingredientCounter = config.equipment.find(equipment => equipment.id === 'back-prep-counter');
  const sinkCounter = config.equipment.find(equipment => equipment.id === 'sink-counter');
  const table = config.equipment.find(equipment => equipment.id === 'preparation-table');
  const ingredientDimensions = ingredientCounter?.dimensions ?? { width: 4.4, depth: 0.75 };
  const sinkDimensions = sinkCounter?.dimensions ?? { width: 2.8, depth: 0.75 };
  const decor = new Group();
  decor.name = 'kitchen-decor';

  addPantryShelves(decor, placement.pantryShelves, ingredientDimensions.width);
  // The ingredient station is no longer drawn (VIS08): each arm has its own
  // ingredients beside it on the line; the counter has pots and pans.
  addCookware(decor, placement.ingredientStation, ingredientDimensions.width);
  addSink(decor, placement.sink, sinkDimensions);
  addSupplies(decor, placement.plateRack, config);
  addUnderTable(decor, placement.takeawayBoxes, table?.dimensions.width ?? 2);
  addPizzaPeel(decor, placement.pizzaPeel);
  if (placement.produceCrates) {
    addProduceCrates(decor, placement.produceCrates);
  }
  addPotRack(decor, config);

  return decor;
}
