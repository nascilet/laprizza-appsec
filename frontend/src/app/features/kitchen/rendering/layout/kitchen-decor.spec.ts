import { Box3, Mesh } from 'three';

import { createKitchenDecor } from './kitchen-decor';
import { twoOvenKitchen } from '../../testing/fake-assembly-line';
import type { KitchenConfiguration } from '../../models/kitchen-config.model';

function kitchen(): KitchenConfiguration {
  const config = twoOvenKitchen();
  config.equipment.push({
    id: 'preparation-table', name: 'Table', type: 'table', category: 'kitchen',
    position: { x: 0, y: -2.6, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 },
    dimensions: { width: 2.6, depth: 1.2, height: 0.9 }, model: { type: 'procedural' },
  } as KitchenConfiguration['equipment'][number]);
  return config;
}

// The back wall (y = 4) has the back counter, then a row of grill and griddle.
function kitchenWithStove(): KitchenConfiguration {
  const config = kitchen();
  const item = (id: string, type: string, x: number, width: number) => ({
    id, name: id, type, category: 'kitchen',
    position: { x, y: 3.55, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 },
    dimensions: { width, depth: 0.8, height: 1 }, model: { type: 'procedural' },
  } as KitchenConfiguration['equipment'][number]);
  config.equipment.push(item('back-prep-counter', 'counter', -1.5, 3), item('grill', 'grill', 0.8, 1.2),
    item('griddle', 'griddle', 2, 1.2));
  return config;
}

describe('kitchen decor (VIS08)', () => {
  const decor = createKitchenDecor(kitchen());
  const named = (name: string) => decor.getObjectsByProperty('name', name);

  it('no longer has the plate rack nor the ingredient station', () => {
    expect(named('plate-rack')).toHaveLength(0);
    expect(named('ingredient-station')).toHaveLength(0);
  });

  it('keeps only plates, small bowls and olive oil on the shelves above the back counter', () => {
    const shelves = decor.getObjectByName('pantry-shelves')!;
    for (const name of ['olive-oil-bottle', 'plate-stack', 'bowl-stack']) {
      expect(shelves.getObjectsByProperty('name', name).length, name).toBeGreaterThan(0);
    }
    for (const name of ['stock-pot', 'tomato-tin', 'frying-pan', 'cutting-board']) {
      expect(shelves.getObjectsByProperty('name', name), name).toHaveLength(0);
    }
  });

  it('has an onion being chopped on the board, with its knife, by the frying pan', () => {
    const cookware = decor.getObjectByName('counter-cookware')!;
    for (const name of ['cutting-board', 'onion-being-chopped', 'chefs-knife', 'frying-pan']) {
      expect(cookware.getObjectsByProperty('name', name).length, name).toBeGreaterThan(0);
    }
  });

  it('draws the sink basins down into the counter, with their floor and drain, and a dish rack by them', () => {
    const sink = decor.getObjectByName('sink')!;
    const basins = sink.getObjectsByProperty('name', 'sink-basin');
    expect(basins).toHaveLength(2);
    const box = new Box3().setFromObject(basins[0]);
    expect(box.min.z).toBeLessThan(sink.position.z - 0.15);
    expect(sink.getObjectsByProperty('name', 'dish-rack')).toHaveLength(1);
  });

  it('stands the rack of pots (a Blender model) by the stoves, with room to pass, clear of the other equipment', () => {
    const stove = kitchenWithStove();
    const rack = createKitchenDecor(stove).getObjectByName('pot-rack')!;
    expect(rack).toBeDefined();
    // Beside the griddle (which ends at x 2.6), away from the back counter,
    // with a gap of about 35 cm.
    const left = rack.position.x - rack.userData['width'] / 2;
    expect(left).toBeCloseTo(2.6 + rack.userData['gap'], 5);
    expect(rack.userData['gap']).toBeGreaterThanOrEqual(0.3);
    expect(Math.abs(rack.position.y - 3.6)).toBeLessThan(0.3);
  });

  it('stands the rack of pots by the dishwasher, in the corner, when the stoves have no room for it', () => {
    const config = kitchen();
    const item = (id: string, type: string, x: number, y: number, width: number, depth: number, turn = 0) => ({
      id, name: id, type, category: 'kitchen',
      position: { x, y, z: 0 }, rotation: { x: 0, y: 0, z: turn }, scale: { x: 1, y: 1, z: 1 },
      dimensions: { width, depth, height: 1 }, model: { type: 'procedural' },
    } as KitchenConfiguration['equipment'][number]);
    // Stoves from wall to wall (the room is 12 m wide), the dishwasher on the left wall.
    config.equipment.push(item('grill', 'grill', -5.4, 3.55, 1.2, 0.8), item('griddle', 'griddle', 5.4, 3.55, 1.2, 0.8),
      item('dishwasher', 'dishwasher', -5.6, 0, 1.25, 0.75, Math.PI / 2));
    const rack = createKitchenDecor(config).getObjectByName('pot-rack')!;
    expect(rack).toBeDefined();
    // Against the left wall like the dishwasher, on along it into a corner
    // (the room is 8 m deep, its walls 0.12 m thick).
    expect(rack.position.x).toBeCloseTo(-5.7, 2);
    expect(Math.abs(rack.position.y) + rack.userData['width'] / 2).toBeCloseTo(4 - 0.12 - 0.02, 5);
  });

  it('keeps only pizza boxes, many of them, on the wall shelves of the store', () => {
    const store = decor.getObjectByName('pizzeria-supplies')!;
    const kinds = new Set(store.children.map(child => child.name));
    expect([...kinds].sort()).toEqual(['pizza-boxes', 'wall-shelf']);
    expect(store.getObjectsByProperty('name', 'pizza-boxes').length).toBeGreaterThanOrEqual(14);
  });

  it('runs the box shelves long along their wall, deep, right up to (never over) its door', () => {
    const config = kitchen();
    config.environment.walls = { ...(config.environment.walls ?? {}), right: { openings: [
      { type: 'door', offset: -2.25, width: 0.98, height: 2.1, sillZ: 0 },
    ] } } as typeof config.environment.walls;
    const store = createKitchenDecor(config).getObjectByName('pizzeria-supplies')!;
    store.updateMatrixWorld(true);
    const shelf = new Box3().setFromObject(store.getObjectsByProperty('name', 'wall-shelf')[0]);
    // Along the right wall (world y): from the door's edge (-1.76) on.
    expect(shelf.max.y - shelf.min.y).toBeGreaterThan(3.5);
    expect(shelf.min.y).toBeGreaterThanOrEqual(-1.76 - 1e-3);
    expect(shelf.min.y).toBeLessThan(-1.6);
    expect(shelf.max.x - shelf.min.x).toBeCloseTo(0.5, 2);
  });

  it('turns the box shelves round the corner (an L) when the wall up to it is too short, up to the next door', () => {
    const config = kitchen();
    config.environment.decor.plateRack = { ...config.environment.decor.plateRack,
      position: { x: 4, y: -3.7, z: 0 }, rotation: { x: 0, y: 0, z: 0 } };
    config.environment.walls = { ...(config.environment.walls ?? {}),
      front: { openings: [{ type: 'window', offset: 1.88, width: 1.65, height: 1.35, sillZ: 1.05 }] },
      right: { openings: [{ type: 'door', offset: -1, width: 0.98, height: 2.1, sillZ: 0 }] } } as typeof config.environment.walls;
    const store = createKitchenDecor(config).getObjectByName('pizzeria-supplies')!;
    store.updateMatrixWorld(true);
    const shelves = store.getObjectsByProperty('name', 'wall-shelf').map(shelf => new Box3().setFromObject(shelf));
    // Two shelves on each wall of the corner (front y = -4, right x = 6; walls 0.12 thick).
    const front = shelves.filter(box => box.max.x - box.min.x > box.max.y - box.min.y);
    const right = shelves.filter(box => box.max.y - box.min.y > box.max.x - box.min.x);
    expect(front).toHaveLength(2);
    expect(right).toHaveLength(2);
    // Along the front wall from the window (its edge at 2.705) to the corner.
    expect(front[0].min.x).toBeCloseTo(2.805, 2);
    expect(front[0].max.x).toBeCloseTo(6 - 0.12 - 0.02, 2);
    expect(front[0].min.y).toBeCloseTo(-4 + 0.12 + 0.02, 2);
    // Up the right wall from behind the front shelf to the door (its edge at -1.49).
    expect(right[0].min.y).toBeCloseTo(front[0].max.y, 2);
    expect(right[0].max.y).toBeCloseTo(-1.59, 2);
    expect(right[0].max.x).toBeCloseTo(6 - 0.12 - 0.02, 2);
    // And boxes on all of them, the printed front edge towards the room.
    expect(store.getObjectsByProperty('name', 'pizza-boxes').length).toBeGreaterThanOrEqual(2 * (7 + 3));
  });

  it('keeps flour sacks and crates of tomatoes under the dough table, and no flour on it', () => {
    const under = decor.getObjectByName('under-table-supplies')!;
    expect(under.getObjectsByProperty('name', 'flour-sack').length).toBeGreaterThanOrEqual(2);
    expect(under.getObjectsByProperty('name', 'tomato-crate').length).toBeGreaterThanOrEqual(2);
    expect(named('takeaway-boxes')).toHaveLength(0);
    expect(named('flour-dust')).toHaveLength(0);
  });

  it('draws the crates of onions and mushrooms only where the configuration places them', () => {
    expect(named('produce-store')).toHaveLength(0);

    const config = kitchen();
    config.environment.decor.produceCrates = {
      position: { x: -2, y: -3, z: 0 }, rotation: { x: 0, y: 0, z: Math.PI / 2 }, scale: { x: 1, y: 1, z: 1 },
    };
    const store = createKitchenDecor(config).getObjectByName('produce-store')!;
    expect(store.position.toArray()).toEqual([-2, -3, 0]);
    expect(store.rotation.z).toBeCloseTo(Math.PI / 2);
    expect(store.getObjectsByProperty('name', 'onion-crate')).toHaveLength(2);
    expect(store.getObjectsByProperty('name', 'mushroom-crate')).toHaveLength(2);
  });

  it('puts pots and pans on the counter beside the stoves', () => {
    const cookware = decor.getObjectByName('counter-cookware')!;
    expect(cookware.getObjectsByProperty('name', 'stock-pot').length).toBeGreaterThan(0);
    expect(cookware.getObjectsByProperty('name', 'frying-pan').length).toBeGreaterThan(0);
  });
});
