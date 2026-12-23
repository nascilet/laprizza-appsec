import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Object3D, Texture, TextureLoader, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

import type { KitchenConfiguration, KitchenEquipment, KitchenPlacement } from '../../models/kitchen-config.model';
import { createAssemblyLine, type AssemblyLine } from './assembly-line';

// Stub asset data at the loaders so model and kitchen transforms still run.
function fakeGltfScene(url: string): Group {
  const scene = new Group();
  scene.name = 'Scene';

  const body = new Mesh(new BoxGeometry(1, 2, 1), new MeshStandardMaterial());
  body.position.y = 1;
  scene.add(body);

  if (url.includes('dispenser')) {
    const glass = new Mesh(new BoxGeometry(0.3, 1, 0.3), new MeshStandardMaterial());
    glass.name = 'glass-tube';
    scene.add(glass);
  }

  if (url.includes('robot')) {
    const joint = new Group();
    joint.name = 'robot-joint-shoulder';
    scene.add(joint);
    // The three tools on the flange (VIS08).
    for (const name of ['tool-sauce-nozzle', 'tool-cheese-hopper', 'tool-gripper-palm']) {
      const tool = new Mesh(new BoxGeometry(0.05, 0.05, 0.05), new MeshStandardMaterial());
      tool.name = name;
      joint.add(tool);
    }
  }

  if (url.includes('oven')) {
    const shaft = new Mesh(new BoxGeometry(0.08, 0.18, 0.08), new MeshStandardMaterial());
    shaft.name = 'chimney';
    shaft.position.y = 1.9;
    scene.add(shaft);

    // The mouths, opposite each other, and the spot behind the exit mouth.
    for (const [name, x, z] of [['oven-entry', -0.5, 0], ['oven-exit', 0.5, 0], ['oven-exit-spot', 0.8, 0]] as const) {
      const empty = new Object3D();
      empty.name = name;
      empty.position.set(x, 1, z);
      scene.add(empty);
    }

    // The hidden discs that mark the slots of the oven.
    for (const index of [0, 1]) {
      const slot = new Mesh(new BoxGeometry(0.3, 0.02, 0.3), new MeshStandardMaterial());
      slot.name = `oven-slot-${index}`;
      slot.position.set(-0.2 + index * 0.4, 0.98, 0);
      scene.add(slot);
    }
  }

  return scene;
}

const MODELS = {
  doughDispenser: '/models/assembly-line/dough-dispenser.glb',
  robotArm: '/models/assembly-line/robot-arm.glb',
  pizzaOven: '/models/assembly-line/pizza-oven.glb',
};

function placement(x: number, y: number, z: number): KitchenPlacement {
  return {
    position: { x, y, z },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
  };
}

function config(): KitchenConfiguration {
  const station = (id: string, x: number): KitchenEquipment => ({
    id,
    name: id,
    type: 'counter',
    category: 'assembly-line',
    position: { x, y: -3.2, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    dimensions: { width: 1.5, depth: 0.8, height: 0.9 },
    scale: { x: 1, y: 1, z: 1 },
    model: { type: 'procedural' },
  });

  return {
    id: 'kitchen',
    name: 'Kitchen',
    version: 1,
    units: 'meters',
    coordinateSystem: {
      widthAxis: 'x', depthAxis: 'y', upAxis: 'z',
      origin: 'floor-center', positionReference: 'base-center', rotationUnit: 'radians',
    },
    dimensions: { width: 12, depth: 8, height: 3 },
    environment: {
      decor: {
        pantryShelves: placement(1, 3.75, 0),
        ingredientStation: placement(1, 3.4, 0),
        sink: placement(-3, 3.4, 0),
        plateRack: placement(5.6, 2.5, 0),
        takeawayBoxes: placement(0, 0, 0.92),
        pizzaPeel: placement(0.6, 0, 0.92),
      },
    },
    equipment: [station('c1', -3), station('c2', -1.5), station('c3', 0)],
    assemblyLine: {
      id: 'line',
      name: 'Pizza line',
      direction: 'positive-x',
      mainCounterId: 'c1',
      flowEquipmentIds: ['c2', 'c3'],
      supportingEquipmentIds: [],
      models: MODELS,
      placements: {
        counter: placement(-1.45, -3.2, 0),
        receivingPlatform: placement(-3.275, -3.2, 0.93),
        conveyor: placement(-1.04, -3.2, 0.92),
        doughDispenser: placement(-3.275, -3.2, 0.9),
        feedPipe: placement(-3.275, -3.2, 2.08),
        pizzaOven: placement(1.525, -3.2, 0.95),
        chimney: placement(1.525, -3.2, 2.62),
        robotArms: [-2.016, -1.482, -0.948, -0.414].map(x => placement(x, -2.993, 0.9)),
        exitRollers: placement(1.8263, -2.2, 0),
      },
    },
  };
}

const worldX = (object: Object3D) => object.getWorldPosition(new Vector3()).x;

describe('createAssemblyLine', () => {
  let line: Group;
  let built: AssemblyLine;
  const part = (name: string) => {
    const found = line.getObjectByName(name);
    if (!found) throw new Error(`Missing ${name}`);
    return found;
  };

  let loadGlb: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    loadGlb = vi.fn(async (url: string) => ({ scene: fakeGltfScene(url) }));
    vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(loadGlb as never);
    vi.spyOn(TextureLoader.prototype, 'loadAsync').mockImplementation(async () => new Texture());
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    built = await createAssemblyLine(config());
    line = built.group;
    line.updateMatrixWorld(true);
  });

  afterEach(() => vi.restoreAllMocks());

  it('groups every element under one named object that can be added to the kitchen', () => {
    expect(line.name).toBe('VIS03-AssemblyLine');
  });

  it('contains the counter, conveyor, dispenser, arms and oven', () => {
    for (const name of [
      'assembly-main-counter',
      'conveyor-belt',
      'dough-dispenser',
      'dough-feed-pipe',
      'robot-arm-1',
      'wood-fired-oven',
      'wood-fired-oven-chimney-stack',
    ]) {
      expect(line.getObjectByName(name), name).toBeDefined();
    }
  });

  it('turns the Y-up models into the kitchen Z-up system with their base where they are placed', () => {
    const oven = new Box3().setFromObject(part('wood-fired-oven'));

    // The oven stands on its bench.
    expect(oven.min.z).toBeCloseTo(0.95);
    expect(oven.max.z - oven.min.z).toBeGreaterThan(oven.max.y - oven.min.y);
  });

  it('loads the imported models from the URLs in the back-end configuration', () => {
    const urls = loadGlb.mock.calls.map(([url]) => (url as string).split('?')[0]);

    expect(urls).toEqual(expect.arrayContaining(Object.values(MODELS)));
  });

  it('puts the dispenser on the left and the oven on the right', () => {
    expect(worldX(part('dough-dispenser'))).toBeLessThan(worldX(part('conveyor-belt')));
    expect(worldX(part('conveyor-belt'))).toBeLessThan(worldX(part('wood-fired-oven')));
  });

  it('places the dough dispenser over the start of the belt, fed from the ceiling', () => {
    const dispenser = part('dough-dispenser');
    const belt = new Box3().setFromObject(part('conveyor-belt'));

    expect(belt.min.x).toBeLessThan(worldX(dispenser));
    expect(line.getObjectByName('rectangular-receiving-platform')).toBeUndefined();
    expect(dispenser.getWorldPosition(new Vector3()).z).toBeGreaterThan(0.8);

    const pipeTop = new Box3().setFromObject(part('dough-feed-pipe')).max.z;
    expect(pipeTop).toBeCloseTo(3, 0);
  });

  it('runs the conveyor belt from right under the dispenser into the oven', () => {
    const belt = new Box3().setFromObject(part('conveyor-belt'));
    const entry = part('oven-entry').getWorldPosition(new Vector3());

    // It starts just behind the outlet (in front of the dispenser's back legs).
    expect(belt.min.x).toBeCloseTo(worldX(part('dough-dispenser')) - 0.17, 1);
    // The belt runs flush into the oven's entry mouth, as one piece.
    expect(belt.max.x).toBeCloseTo(entry.x, 2);
  });

  it('positions four robotic arms along the belt, between the dispenser and the oven', () => {
    const arms = [1, 2, 3, 4].map(i => part(`robot-arm-${i}`));
    const xs = arms.map(worldX);

    expect(line.getObjectByName('robot-arm-5')).toBeUndefined();
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
    xs.forEach(x => {
      expect(x).toBeGreaterThan(worldX(part('dough-dispenser')));
      expect(x).toBeLessThan(worldX(part('wood-fired-oven')));
    });
  });

  it('gives each arm the tool of its role: sauce nozzle, cheese hopper or gripper', () => {
    const shown = (arm: number) => ['tool-sauce-nozzle', 'tool-cheese-hopper', 'tool-gripper-palm']
      .filter(name => part(`robot-arm-${arm}`).getObjectByName(name)?.visible);

    // Four arms: one sauce arm, the cheese arm and two topping arms.
    expect([1, 2, 3, 4].map(shown)).toEqual([
      ['tool-sauce-nozzle'], ['tool-cheese-hopper'], ['tool-gripper-palm'], ['tool-gripper-palm'],
    ]);
  });

  it('puts the ingredient stations on a rack right behind the arms, away from the belt', () => {
    const rack = new Box3().setFromObject(part('ingredient-rack'));
    const belt = part('conveyor-belt').getWorldPosition(new Vector3());
    const arm = part('robot-arm-1').getWorldPosition(new Vector3());

    // The belt is in front of the arms (lower y here): the rack is behind them, within reach.
    expect(belt.y).toBeLessThan(arm.y);
    expect(rack.min.y).toBeGreaterThan(arm.y + 0.3);
    expect(rack.max.y).toBeLessThan(arm.y + 0.9);
    expect(rack.min.z).toBeCloseTo(0, 1);

    // A tank and a hose for the sauce arm, bins for the cheese and topping arms.
    expect(line.getObjectByName('sauce-tank-1')).toBeDefined();
    expect(line.getObjectByName('sauce-hose-1')).toBeDefined();
    expect(line.getObjectByName('station-bin-2-1')).toBeDefined();
    expect(line.getObjectByName('station-bin-3-6')).toBeDefined();
    expect(line.getObjectByName('sauce-tank-2')).toBeUndefined();
  });

  it('keeps each arm as a separate copy with its own joints, ready to be animated in Sprint 3', () => {
    const first = part('robot-arm-1');
    const second = part('robot-arm-2');

    expect(first).not.toBe(second);
    expect(first.getObjectByName('robot-joint-shoulder')).not.toBe(second.getObjectByName('robot-joint-shoulder'));

    first.rotation.z = 1;
    expect(second.rotation.z).toBe(0);
  });

  it('uses the configured transforms and count of the assembly line equipment', async () => {
    const layout = config();
    const placements = {
      ...layout.assemblyLine.placements,
      pizzaOven: {
        position: { x: 3, y: -2.5, z: 0.1 },
        rotation: { x: 0, y: 0, z: 0.2 },
        scale: { x: 1.05, y: 0.9, z: 0.95 },
      },
      conveyor: {
        position: { x: -0.5, y: -2.5, z: 0.92 },
        rotation: { x: 0, y: 0.05, z: 0 },
        scale: { x: 0.9, y: 1.1, z: 1 },
      },
      robotArms: [
        {
          position: { x: -1, y: -2.25, z: 0.9 },
          rotation: { x: 0, y: 0, z: 0.1 },
          scale: { x: 0.95, y: 0.95, z: 0.95 },
        },
        {
          position: { x: 0.5, y: -2.2, z: 0.9 },
          rotation: { x: 0, y: 0, z: -0.1 },
          scale: { x: 1, y: 1, z: 1 },
        },
      ],
    };
    layout.assemblyLine.placements = placements;
    built = await createAssemblyLine(layout);
    line = built.group;

    const parts = [
      ['wood-fired-oven', placements.pizzaOven],
      ['robot-arm-1', placements.robotArms[0]],
      ['robot-arm-2', placements.robotArms[1]],
    ] as const;
    for (const [name, { position, rotation, scale }] of parts) {
      const object = part(name);
      expect(object.position.toArray()).toEqual([position.x, position.y, position.z]);
      expect(object.rotation.toArray().slice(0, 3)).toEqual([rotation.x, rotation.y, rotation.z]);
      expect(object.scale.toArray()).toEqual([scale.x, scale.y, scale.z]);
    }
    expect(line.getObjectByName('robot-arm-3')).toBeUndefined();

    // The belt keeps its configured height, side, tilt and scale, and only
    // stretches along the line to reach the oven's entry mouth.
    const belt = part('conveyor-belt');
    const { position, rotation, scale } = placements.conveyor;
    expect(belt.position.y).toBeCloseTo(position.y);
    expect(belt.position.z).toBeCloseTo(position.z);
    expect(belt.rotation.toArray().slice(0, 3)).toEqual([rotation.x, rotation.y, rotation.z]);
    expect(belt.scale.toArray()).toEqual([scale.x, scale.y, scale.z]);
  });

  it('shows pizzas at the arm stations on the belt and a baked pizza after the oven, while the line is idle', () => {
    const showcase = part('assembly-showcase-pizzas');
    const pizzas = showcase.children.filter(child => child.userData['isPizza'] === true);

    // One pizza per arm and the baked one on the exit table.
    expect(pizzas).toHaveLength(5);
    pizzas.forEach(pizza => expect(pizza.getWorldPosition(new Vector3()).z).toBeGreaterThanOrEqual(0.9));
    const spot = part('oven-exit-spot').getWorldPosition(new Vector3());
    const baked = pizzas.map(pizza => pizza.getWorldPosition(new Vector3())).find(p => p.distanceTo(spot) < 0.2);
    expect(baked).toBeDefined();
  });

  it('hides the slot discs of the oven model and keeps their places as the oven slots', () => {
    const slots = built.ovens[0].slots;

    expect(slots).toHaveLength(2);
    expect(slots[0].radius).toBeGreaterThan(0);
    expect(part('oven-slot-0').visible).toBe(false);
  });

  it('builds one oven per placement when the configuration lists several (VIS08)', async () => {
    const layout = config();
    const first = layout.assemblyLine.placements.pizzaOven as KitchenPlacement;
    layout.assemblyLine.placements.pizzaOven = [first, placement(1.525, 1.5, 0)];

    built = await createAssemblyLine(layout);
    line = built.group;
    line.updateMatrixWorld(true);

    const second = part('wood-fired-oven-2');
    expect(second).not.toBe(part('wood-fired-oven'));
    expect(built.ovens.map(oven => oven.index)).toEqual([0, 1]);
    expect(built.ovens[1].root).toBe(second);
    expect(second.position.y).toBe(1.5);
    expect(built.ovens[1].slots).toHaveLength(2);
    // Each oven has its own chimney up to the ceiling.
    expect(line.getObjectByName('wood-fired-oven-chimney-stack')).toBeDefined();
    expect(line.getObjectByName('wood-fired-oven-2-chimney-stack')).toBeDefined();
  });

  it('puts the ovens on one bench, which goes on behind them as the exit table, with the loading arm between them (VIS08)', async () => {
    const layout = config();
    const first = layout.assemblyLine.placements.pizzaOven as KitchenPlacement;
    layout.assemblyLine.placements.pizzaOven = [first, placement(1.525, -4.8, 0.95)];

    built = await createAssemblyLine(layout);
    line = built.group;
    line.updateMatrixWorld(true);

    expect(line.getObjectByName('oven-transfer-belt')).toBeUndefined();
    const loader = part('oven-loader-arm').getWorldPosition(new Vector3());
    // In the gap between the two ovens, behind their mouths.
    expect(loader.y).toBeLessThan(-3.2);
    expect(loader.y).toBeGreaterThan(-4.8);
    expect(loader.x).toBeGreaterThan(part('oven-entry').getWorldPosition(new Vector3()).x);

    const bench = new Box3().setFromObject(part('oven-bench'));
    expect(line.getObjectByName('oven-exit-table')).toBeUndefined();
    for (const oven of [part('wood-fired-oven'), part('wood-fired-oven-2')]) {
      const box = new Box3().setFromObject(oven);
      expect(bench.containsPoint(box.getCenter(new Vector3()).setZ(bench.max.z - 0.01))).toBe(true);
      // One table: the bench goes on behind the exit mouths, where the
      // baked pizzas are put.
      const exit = oven.getObjectByName('oven-exit')!.getWorldPosition(new Vector3());
      expect(bench.max.x).toBeGreaterThan(exit.x + 1.1);
      const spot = oven.getObjectByName('oven-exit-spot')!.getWorldPosition(new Vector3());
      expect(bench.containsPoint(spot.setZ(bench.max.z - 0.01))).toBe(true);
    }
  });

  it('uses the default model files when the configuration does not list them', async () => {
    loadGlb.mockClear();
    const layout = config();
    delete layout.assemblyLine.models;

    await createAssemblyLine(layout);

    const urls = loadGlb.mock.calls.map(([url]) => url as string);
    expect(urls.every(url => url.startsWith('/models/assembly-line/'))).toBe(true);
    expect(urls).toHaveLength(3);
  });

  it('fails clearly when a model cannot be loaded, instead of showing a partial line', async () => {
    loadGlb.mockRejectedValueOnce(new Error('404 pizza-oven.glb'));

    await expect(createAssemblyLine(config())).rejects.toThrow('pizza-oven.glb');
  });
});
