// VIS03/VIS08: builds the assembly line of the kitchen from its JSON placements: the Blender models
// (oven, dough dispenser, robotic arms) and the procedural furniture (line-furniture.ts), with the
// ingredient stations behind the arms and the loading arm between the ovens.

import {
  Box3,
  Group,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PointLight,
  Vector3,
} from 'three';

import type {
  AssemblyLineModels,
  KitchenConfiguration,
  KitchenPlacement,
} from '../../models/kitchen-config.model';
import { computeAssemblyLineDimensions } from '../../domain/assembly-line-layout';
import { ovenFeed } from '../../domain/oven-feed';
import { armRoles, type ArmTool } from '../../domain/arm-stations';
import { disposeObjectResources } from '../dispose-object-resources';
import { FALLBACK_MODEL_PATH, versionedModel, warnMissingAsset } from '../asset-fallbacks';
import { loadGlb, type ModelOptions } from './glb-loader';
import { loadAssemblyPbrPalette, cloneWithTiling, type AssemblyPbrPalette } from './assembly-pbr-materials';
import { applyGlbPbrMaterials } from './apply-glb-pbr';
import { createPizza } from './pizza';
import {
  DISPENSER_GLASS_RADIUS,
  DISPENSER_PARTS,
  OVEN_LOADER,
  OVEN_PARTS,
  OVEN_SLOT_PATTERN,
  SHOWCASE_PIZZAS,
  ovenName,
  ovenFireNodes,
} from './glb-parts';
import { IngredientStations } from './ingredient-stations';
import { OvenLoader } from './oven-loader';
import {
  CONVEYOR_SURFACE_HEIGHT,
  ConveyorFrame,
  addOvenBench,
  brightSteel,
  createChimneyExtension,
  createConveyor,
  createDoughFeedPipe,
  createUnifiedCounter,
} from './line-furniture';

// The belt starts right under the dispenser outlet (the dough falls straight
// onto it), just in front of the dispenser's back legs.
const BELT_BEHIND_OUTLET = 0.17;

export interface OvenSlot {
  // Top of the slot's hearth, in line coordinates.
  position: Vector3;
  radius: number;
}

export interface AssemblyLineOven {
  root: Object3D;
  index: number;
  slots: OvenSlot[];
}

// The built line and the parts the animation (VIS08) works with.
export interface AssemblyLine {
  group: Group;
  ovens: AssemblyLineOven[];
  dispenser: { root: Object3D; tubeRadius: number };
  stations: IngredientStations | null;
  loader: OvenLoader | null;
}

function applyPlacement(object: Object3D, { position, rotation, scale }: KitchenPlacement): void {
  object.position.set(position.x, position.y, position.z);
  object.rotation.set(rotation.x, rotation.y, rotation.z);
  object.scale.set(scale.x, scale.y, scale.z);
}

function addOvenFireLight(oven: Group): void {
  const fires = ovenFireNodes(oven);
  if (fires.length === 0) {
    return;
  }

  // A wood fire glows orange; the light is modest so the inside of the oven
  // reads as lit by the fire, not as red-hot (the flames are particles, see
  // oven-fire.ts, and flicker this light). It casts no shadow, so its reach
  // stays inside the dome: through the stone it would light the ceiling and
  // the floor under the hearth. What leaves by the open mouths is the light
  // of oven-fire.ts. One light between the fires facing each other.
  const glow = new PointLight(0xff8a3c, 7, 0.85, 2);
  glow.name = 'oven-fire-light';
  glow.castShadow = false;

  oven.updateMatrixWorld(true);
  fires.forEach(fire => glow.position.add(fire.getWorldPosition(new Vector3())));
  glow.position.divideScalar(fires.length);
  glow.position.z += 0.08;
  oven.worldToLocal(glow.position);
  oven.add(glow);

  // The glowing parts (embers) do not cast shadows.
  oven.traverse(object => {
    if (!(object instanceof Mesh)) {
      return;
    }
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    if (materials.some(material => material instanceof MeshStandardMaterial && material.emissiveIntensity > 0.35)) {
      object.castShadow = false;
    }
  });
}

// The arm model carries the three tools on the same flange; each arm shows
// the one of its role (arm-stations.ts).
function showArmTool(robot: Object3D, tool: ArmTool): void {
  robot.traverse(object => {
    const variant = /^tool-(sauce|cheese|gripper)/.exec(object.name)?.[1];
    if (variant) {
      object.visible = variant === tool;
    }
  });
}

// The rank of each arm along the belt (0 = nearest the receiving platform).
function trackOrder(arms: KitchenPlacement[], platform: KitchenPlacement): number[] {
  const distance = (arm: KitchenPlacement) =>
    Math.hypot(arm.position.x - platform.position.x, arm.position.y - platform.position.y);
  const rank: number[] = [];
  arms.map((arm, index) => ({ index, d: distance(arm) }))
    .sort((a, b) => a.d - b.d)
    .forEach(({ index }, position) => {
      rank[index] = position;
    });
  return rank;
}

// The oven model marks its slots with hidden discs `oven-slot-N`: the pizzas
// in the oven are the ones the plan puts there; each slot keeps its place
// (line coordinates, once the oven is placed) and the room it has. The slots
// are numbered from the middle of the hearth outwards, so a pizza on its own
// in the oven bakes in the middle, not just inside the mouth.
function ovenSlots(line: Group, oven: Object3D): OvenSlot[] {
  line.updateMatrixWorld(true);
  const centre = line.worldToLocal(oven.getWorldPosition(new Vector3()));
  // To the millimetre, so that slots mirrored about the middle keep their order.
  const fromCentre = (slot: OvenSlot) =>
    Math.round(1000 * Math.hypot(slot.position.x - centre.x, slot.position.y - centre.y));
  const slots: OvenSlot[] = [];
  oven.traverse(object => {
    const match = OVEN_SLOT_PATTERN.exec(object.name);
    if (!match) {
      return;
    }
    object.visible = false;
    const bounds = new Box3().setFromObject(object);
    const top = bounds.getCenter(new Vector3()).setZ(bounds.max.z);
    slots[Number(match[1])] = {
      position: line.worldToLocal(top),
      radius: Math.min(bounds.max.x - bounds.min.x, bounds.max.y - bounds.min.y) / 2,
    };
  });
  // Stable: slots as far from the middle keep the model's order.
  return slots.filter(Boolean).sort((a, b) => fromCentre(a) - fromCentre(b));
}

function modelUrl(models: AssemblyLineModels | undefined, key: keyof AssemblyLineModels, fileName: string): string {
  const fromConfig = models?.[key];
  const url = fromConfig ?? `${FALLBACK_MODEL_PATH}${fileName}`;
  if (!fromConfig) {
    warnMissingAsset(`assemblyLine.models.${key}`, url);
  }
  return versionedModel(url);
}

export async function createAssemblyLine(config: KitchenConfiguration): Promise<AssemblyLine> {
  const group = new Group();
  group.name = 'VIS03-AssemblyLine';

  // The models are the slowest part of the kitchen (the oven alone is about
  // 3 MB): they are requested at once, alongside the textures, instead of
  // one after the other once the textures are ready.
  const models = requestModels(config);

  let palette: AssemblyPbrPalette;
  try {
    palette = await loadAssemblyPbrPalette(config.assemblyLine.materials);
  } catch (error) {
    discardModels(models);
    throw error;
  }

  try {
    return await populateAssemblyLine(group, config, palette, models);
  } catch (error) {
    discardModels(models);
    disposeObjectResources(group, Object.values(palette));
    throw error;
  }
}

interface RequestedModels {
  oven: Promise<Group>;
  dispenser: Promise<Group>;
  robotArm: Promise<Group> | null;
}

function requestModels(config: KitchenConfiguration): RequestedModels {
  const { models, placements } = config.assemblyLine;

  const request = (key: keyof AssemblyLineModels, file: string, options: ModelOptions) => {
    const model = loadGlb(modelUrl(models, key, file), options);
    // Rejections are handled where each model is awaited (or discarded).
    model.catch(() => undefined);
    return model;
  };

  return {
    oven: request('pizzaOven', 'pizza-oven.glb', { width: 2.02, height: 1.35, depth: 1.72 }),
    dispenser: request('doughDispenser', 'dough-dispenser.glb', { width: 0.9, height: 1.66, depth: 0.9 }),
    robotArm: placements.robotArms.length > 0
      ? request('robotArm', 'robot-arm.glb', { width: 0.55, height: 1.25, depth: 0.85 })
      : null,
  };
}

// Frees the models that arrive after the kitchen gave up building the line.
function discardModels(models: RequestedModels): void {
  for (const model of [models.oven, models.dispenser, models.robotArm]) {
    model?.then(group => {
      if (!group.parent) {
        disposeObjectResources(group);
      }
    }, () => undefined);
  }
}

async function populateAssemblyLine(
  line: Group,
  config: KitchenConfiguration,
  palette: AssemblyPbrPalette,
  models: RequestedModels,
): Promise<AssemblyLine> {
  const { placements } = config.assemblyLine;
  const layout = computeAssemblyLineDimensions(config);
  const steel = brightSteel(palette.stainless);

  const ovenPrototype = await models.oven;
  applyGlbPbrMaterials(ovenPrototype, palette);

  const ovenList = Array.isArray(placements.pizzaOven) ? placements.pizzaOven : [placements.pizzaOven];
  // Copies are taken before the first oven gets its light.
  const copies = ovenList.map((_, index) => (index === 0 ? ovenPrototype : ovenPrototype.clone(true)));
  const ovens: AssemblyLineOven[] = ovenList.map((placement, index) => {
    const oven = copies[index];
    oven.name = ovenName(index);
    line.add(oven);
    addOvenFireLight(oven);
    applyPlacement(oven, placement);
    const chimney = createChimneyExtension(line, oven, config.dimensions.height - 0.08);
    if (chimney) {
      line.add(chimney);
    }
    return { root: oven, index, slots: ovenSlots(line, oven) };
  });

  // The belt runs right up to the mouths of the ovens (oven-feed.ts).
  const frame = new ConveyorFrame(placements.conveyor);
  line.updateMatrixWorld(true);
  const entries = ovens
    .map(oven => oven.root.getObjectByName(OVEN_PARTS.entry))
    .filter((entry): entry is Object3D => entry !== undefined)
    .map(entry => frame.toLocal(line.worldToLocal(entry.getWorldPosition(new Vector3()))));
  const dispenserAt = frame.toLocal(new Vector3(placements.doughDispenser.position.x, placements.doughDispenser.position.y, 0));
  const beltStart = Math.min(-layout.conveyorLength / 2, dispenserAt.x - BELT_BEHIND_OUTLET);
  const feed = ovenFeed(beltStart, layout.conveyorLength / 2, entries);

  const counterAt = frame.toLocal(new Vector3(placements.counter.position.x, placements.counter.position.y, 0));
  const counterStart = counterAt.x - layout.counterLength / 2;
  const counterLength = Math.max(layout.counterLength, feed.beltEnd - counterStart);
  const counter = createUnifiedCounter(steel, cloneWithTiling(palette.darkMetal, 0.5, 0.5),
    counterLength, layout.counterDepth, layout.counterHeight);
  applyPlacement(counter, placements.counter);
  counter.position.copy(frame.toLine(counterStart + counterLength / 2, counterAt.y, placements.counter.position.z));
  line.add(counter);

  const conveyorLength = feed.beltEnd - beltStart;
  const conveyor = createConveyor(palette, conveyorLength, layout.conveyorWidth);
  applyPlacement(conveyor, placements.conveyor);
  conveyor.position.copy(frame.toLine(beltStart + conveyorLength / 2, 0, placements.conveyor.position.z));
  line.add(conveyor);

  // The ovens' bench, the exit table behind them and the loading arm.
  addOvenBench(line, ovens.map(oven => oven.root), frame, palette);
  let loader: OvenLoader | null = null;
  if (feed.loader) {
    const bench = Math.min(...ovens.map(oven => new Box3().setFromObject(oven.root).min.z));
    loader = new OvenLoader(OVEN_LOADER, frame.toLine(feed.loader.x, feed.loader.y, bench), steel, palette.darkMetal);
    loader.face(frame.toLine(feed.beltEnd, 0, 0).sub(loader.group.position));
    line.add(loader.group);
  }

  // Pizzas shown while the line is idle; the playback (VIS08) hides them.
  const showcase = new Group();
  showcase.name = SHOWCASE_PIZZAS;
  line.add(showcase);

  const dispenser = await models.dispenser;
  line.add(dispenser);
  dispenser.name = 'dough-dispenser';
  applyGlbPbrMaterials(dispenser, palette);
  applyPlacement(dispenser, placements.doughDispenser);
  line.updateMatrixWorld(true);
  const glass = dispenser.getObjectByName(DISPENSER_PARTS.glassTube);
  if (!glass) {
    warnMissingAsset(DISPENSER_PARTS.glassTube, String(DISPENSER_GLASS_RADIUS));
  }
  const tubeRadius = glass ? DISPENSER_GLASS_RADIUS * glass.getWorldScale(new Vector3()).x : 0.15;
  const feedPipe = createDoughFeedPipe(steel, config.dimensions.height - placements.feedPipe.position.z, tubeRadius);
  applyPlacement(feedPipe, placements.feedPipe);
  line.add(feedPipe);

  let stations: IngredientStations | null = null;
  if (models.robotArm) {
    const robotPrototype = await models.robotArm;
    applyGlbPbrMaterials(robotPrototype, palette);

    // Roles go along the belt, from the dispenser: sauces, cheese, toppings.
    const order = trackOrder(placements.robotArms, placements.receivingPlatform);
    const trackRoles = armRoles(placements.robotArms.length);
    const roles = order.map(rank => trackRoles[rank]);
    placements.robotArms.forEach((placement, index) => {
      const robot = robotPrototype.clone(true);
      robot.name = `robot-arm-${index + 1}`;
      applyPlacement(robot, placement);
      showArmTool(robot, roles[index]?.tool ?? 'gripper');
      line.add(robot);

      const pizza = createPizza(index, { seed: 11 + index * 17 });
      // Project the pizza onto the conveyor without inheriting the arm's pose.
      conveyor.worldToLocal(pizza.position.copy(robot.position));
      pizza.position.set(pizza.position.x, 0, CONVEYOR_SURFACE_HEIGHT);
      conveyor.localToWorld(pizza.position);
      pizza.quaternion.copy(conveyor.quaternion);
      showcase.add(pizza);
    });

    stations = new IngredientStations(placements.robotArms, roles, order, steel, palette.darkMetal);
    line.add(stations.group);
  }

  // A baked pizza waits on the table at the exit of the first oven.
  const bakedPizza = createPizza(3, { baked: true, seed: 99 });
  const spot = ovens[0].root.getObjectByName(OVEN_PARTS.exitSpot);
  line.updateMatrixWorld(true);
  if (spot) {
    line.worldToLocal(spot.getWorldPosition(bakedPizza.position));
  }
  showcase.add(bakedPizza);

  return { group: line, ovens, dispenser: { root: dispenser, tubeRadius }, stations, loader };
}
