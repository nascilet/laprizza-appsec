import type { Object3D } from 'three';

export const OVEN_PARTS = {
  // Where the wood fire burns (flames and fire light): `oven-fire`, and
  // `oven-fire-2` for the fire facing it.
  fire: 'oven-fire',
  chimney: 'chimney',
  // In front of each mouth at hearth height, and where a baked pizza is put
  // on the exit table.
  entry: 'oven-entry',
  exit: 'oven-exit',
  exitSpot: 'oven-exit-spot',
  // The top of the stone ramp at the exit mouth (the exit point is at its
  // foot, on the bench).
  exitTop: 'oven-exit-top',
  // The exit belt: the wire mesh from inside the oven, through the exit mouth
  // and down the ramp (to the exit point), and where it starts inside.
  belt: 'oven-exit-belt',
  beltStart: 'oven-belt-start',
} as const;

// The arm that loads the ovens beside the belt (oven-feed.ts).
export const OVEN_LOADER = 'oven-loader-arm';

export const DISPENSER_PARTS = {
  glassTube: 'glass-tube',
} as const;

export const DISPENSER_GLASS_RADIUS = 0.26;

// The slots of the oven model: hidden discs `oven-slot-N`.
export const OVEN_SLOT_PATTERN = /^oven-slot-(\d+)$/;

export const SHOWCASE_PIZZAS = 'assembly-showcase-pizzas';

export const ROBOT_JOINTS = {
  base: 'joint-1-base',
  shoulder: 'joint-2-shoulder',
  elbow: 'joint-3-elbow',
  wrist: 'joint-4-wrist',
} as const;

// The tools of the arm model (VIS08): the fingers of the gripper and the
// point where the sauce hose connects to the dosing nozzle.
export const ARM_TOOL_PARTS = {
  fingers: ['tool-gripper-finger-a', 'tool-gripper-finger-b'],
  pads: ['tool-gripper-pad-a', 'tool-gripper-pad-b'],
  hosePort: 'tool-sauce-hose-port',
  nozzle: 'tool-sauce-nozzle',
  // The joint the tools are on, and the grid under the cheese hopper.
  tool: 'joint-5-tool',
  hopperGrid: 'tool-cheese-grid',
} as const;

// The crust waiting at the bottom of the tube, and the outlet under the
// cabinet where it drops out.
export const DISPENSER_CRUST = 'dough-0';
export const DISPENSER_DROP = 'dispenser-outlet';

// The first oven keeps the VIS03 name; the others are numbered.
export function ovenName(index: number): string {
  return index === 0 ? 'wood-fired-oven' : `wood-fired-oven-${index + 1}`;
}

// Every fire node of an oven model (`oven-fire`, `oven-fire-2`...).
export const OVEN_FIRE_PATTERN = /^oven-fire(-\d+)?$/;

export function ovenFireNodes(root: Object3D): Object3D[] {
  const fires: Object3D[] = [];
  root.traverse(object => {
    if (OVEN_FIRE_PATTERN.test(object.name)) {
      fires.push(object);
    }
  });
  return fires;
}
