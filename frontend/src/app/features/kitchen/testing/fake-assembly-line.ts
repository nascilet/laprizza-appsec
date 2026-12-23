// VIS08 tests: an assembly line built by VIS03 from stand-in models that have
// the parts the animation uses (arm joints, dispenser stack, oven slots and fire).

import { BoxGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, Texture, TextureLoader } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { vi } from 'vitest';

import type { KitchenConfiguration, KitchenPlacement } from '../models/kitchen-config.model';

const box = (name: string, x = 0, y = 0, z = 0, size = 0.1) => {
  const mesh = new Mesh(new BoxGeometry(size, size, size), new MeshStandardMaterial());
  mesh.name = name;
  mesh.position.set(x, y, z);
  return mesh;
};

function fakeScene(url: string): Group {
  const scene = new Group();
  scene.add(box('body', 0, 0.5, 0, 1));

  if (url.includes('robot')) {
    const base = new Group();
    base.name = 'joint-1-base';
    const shoulder = new Group();
    shoulder.name = 'joint-2-shoulder';
    const elbow = new Group();
    elbow.name = 'joint-3-elbow';
    const wrist = new Group();
    wrist.name = 'joint-4-wrist';
    scene.add(base);
    base.add(shoulder);
    shoulder.add(elbow);
    elbow.add(wrist);
    // The tools (VIS08) on their joint: the gripper fingers and pads, the
    // cheese hopper grid and where the sauce hose connects.
    const tool = new Group();
    tool.name = 'joint-5-tool';
    wrist.add(tool);
    const fingers = [box('tool-gripper-finger-a', -0.035, -0.4, -0.5, 0.02), box('tool-gripper-finger-b', 0.035, -0.4, -0.5, 0.02)];
    fingers.forEach((finger, index) => finger.add(box(`tool-gripper-pad-${'ab'[index]}`, 0, 0, -0.02, 0.01)));
    tool.add(...fingers, box('tool-cheese-grid', 0, -0.4, -0.52, 0.05));
    const port = new Group();
    port.name = 'tool-sauce-hose-port';
    port.position.set(0, -0.35, -0.42);
    tool.add(port);
  }
  if (url.includes('dispenser')) {
    scene.add(box('glass-tube', 0, 1, 0));
    scene.add(box('dough-0', 0, 0.7, 0));
    const outlet = new Group();
    outlet.name = 'dispenser-outlet';
    outlet.position.set(0, 0.3, 0);
    scene.add(outlet);
  }
  if (url.includes('oven')) {
    scene.add(box('chimney', 0, 1.9, 0));
    // The VIS08 oven model: hidden slot discs and the nodes where its two
    // fires burn, facing each other.
    [0, 1, 2, 3, 4].forEach(index => scene.add(box(`oven-slot-${index}`, -0.4 + index * 0.2, 1, 0, 0.3)));
    (['oven-fire', 'oven-fire-2'] as const).forEach((name, side) => {
      const fire = new Group();
      fire.name = name;
      fire.position.set(0, 1.1, side === 0 ? -0.5 : 0.5);
      scene.add(fire);
    });
    // In front of the entry and exit mouths, and the spot on the exit table.
    // The exit: the top of its stone ramp, its foot on the bench.
    // The oven's belt starts at the entry and runs to the foot of the ramp.
    ([['oven-entry', -0.5, 1, 0], ['oven-belt-start', -0.45, 1, 0], ['oven-exit-top', 0.2, 1, 0], ['oven-exit', 0.5, 0.9, 0],
      ['oven-exit-spot', 0.8, 0.9, 0]] as const)
      .forEach(([name, x, y, z]) => {
        const node = new Group();
        node.name = name;
        node.position.set(x, y, z);
        scene.add(node);
      });
    const belt = new Mesh(new PlaneGeometry(1, 0.4), new MeshStandardMaterial({ name: 'keep_oven_belt', map: new Texture() }));
    belt.name = 'oven-exit-belt';
    scene.add(belt);
  }
  return scene;
}

export function mockAssemblyModels(): void {
  vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation((async (url: string) => ({ scene: fakeScene(url) })) as never);
  vi.spyOn(TextureLoader.prototype, 'loadAsync').mockImplementation(async () => new Texture());
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
}

const placement = (x: number, y: number, z: number): KitchenPlacement => ({
  position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 },
});

export function twoOvenKitchen(): KitchenConfiguration {
  const station = (id: string, x: number) => ({
    id, name: id, type: 'counter' as const, category: 'assembly-line' as const,
    position: { x, y: 0.65, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
    dimensions: { width: 1.7, depth: 0.8, height: 0.95 }, scale: { x: 1, y: 1, z: 1 },
    model: { type: 'procedural' as const },
  });

  return {
    id: 'kitchen', name: 'Kitchen', version: 1, units: 'meters',
    coordinateSystem: {
      widthAxis: 'x', depthAxis: 'y', upAxis: 'z',
      origin: 'floor-center', positionReference: 'base-center', rotationUnit: 'radians',
    },
    dimensions: { width: 12, depth: 8, height: 3 },
    environment: {
      decor: {
        pantryShelves: placement(1, 3.75, 0), ingredientStation: placement(1, 3.4, 0), sink: placement(-3, 3.4, 0),
        plateRack: { ...placement(5.6, 0.1, 0), rotation: { x: 0, y: 0, z: Math.PI / 2 } }, takeawayBoxes: placement(0, 0, 0.92), pizzaPeel: placement(0.6, 0, 0.92),
      },
    },
    equipment: [station('preparation-counter-01', -2.45), station('preparation-counter-02', -0.7), station('preparation-counter-03', 1.2)],
    assemblyLine: {
      id: 'line', name: 'Pizza line', direction: 'positive-x',
      mainCounterId: 'preparation-counter-01',
      flowEquipmentIds: ['preparation-counter-02', 'preparation-counter-03'],
      supportingEquipmentIds: [],
      placements: {
        counter: placement(-0.55, 0.77, 0),
        receivingPlatform: placement(-2.925, 0.65, 0.98),
        conveyor: placement(-0.14, 0.65, 0.97),
        doughDispenser: placement(-2.925, 0.65, 0.95),
        feedPipe: placement(-2.925, 0.65, 2.6),
        // Side by side on the bench: the first in line with the belt, the
        // second beside it, with the loading arm in the gap between them.
        pizzaOven: [placement(3.83, 0.65, 0.95), placement(3.83, -0.95, 0.95)],
        chimney: placement(3.58, 0.72, 2.53),
        // Six arms: three sauces, the cheese, two topping arms (the last one
        // with the oregano shaker).
        robotArms: [-1.815, -1.145, -0.475, 0.195, 0.865, 1.535].map(x => placement(x, 1.01, 0.95)),
        exitRollers: placement(4, -0.825, 0),
      },
    },
  };
}
