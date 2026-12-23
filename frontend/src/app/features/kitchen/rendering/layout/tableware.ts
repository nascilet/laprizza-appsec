// VIS08: the loose tableware and cookware of the kitchen (pantry shelves, counter by the stoves),
// all from the same Blender model (scripts/blender/generate_kitchen_props.py, tableware.glb): one
// piece of each, copied into each stack.

import { Group, Object3D } from 'three';

import { versionedModel } from '../asset-fallbacks';
import { loadGltfScene } from '../assembly-line/glb-loader';
import { enableShadows } from '../shadows';
import { brushMetals } from './prop-models';

const TABLEWARE_MODEL = versionedModel('/models/kitchen/tableware.glb');
// The sizes of the model's pieces (metres).
const PLATE_RADIUS = 0.12;
const BOWL_RADIUS = 0.075;
const POT_RADIUS = 0.16;
const PAN_RADIUS = 0.15;

let pieces: Promise<Map<string, Object3D>> | null = null;

function loadPieces(): Promise<Map<string, Object3D>> {
  pieces ??= loadGltfScene(TABLEWARE_MODEL).then(async scene => {
    await brushMetals(scene).catch(() => undefined);
    const found = new Map<string, Object3D>();
    for (const object of scene.children) {
      if (object.name.startsWith('tw-')) {
        enableShadows(object);
        found.set(object.name, object);
      }
    }
    return found;
  });
  return pieces;
}

// `count` copies of a piece stacked `step` apart (scaled by `scale`), in Z-up.
function fill(holder: Group, name: string, count: number, scale: number, step: number): void {
  loadPieces()
    .then(found => {
      const source = found.get(name);
      if (!source) {
        return;
      }
      for (let index = 0; index < count; index++) {
        const copy = source.clone();
        // The model is Y-up.
        const upright = new Group();
        upright.rotation.x = Math.PI / 2;
        upright.scale.setScalar(scale);
        upright.position.z = index * step * scale;
        copy.position.set(0, 0, 0);
        upright.add(copy);
        holder.add(upright);
      }
    })
    .catch(() => undefined);
}

function holder(name: string): Group {
  const group = new Group();
  group.name = name;
  return group;
}

const GREEN = 0x24463a;
const GREY = 0x8d8a84;

export function plateStack(count: number, radius = PLATE_RADIUS, colour?: number): Group {
  const stack = holder('plate-stack');
  fill(stack, colour === GREEN ? 'tw-plate-green' : 'tw-plate', count, radius / PLATE_RADIUS, 0.016);
  return stack;
}

export function bowlStack(count: number, radius = BOWL_RADIUS, colour?: number): Group {
  const stack = holder('bowl-stack');
  fill(stack, colour === GREY ? 'tw-bowl-grey' : 'tw-bowl', count, radius / BOWL_RADIUS, 0.022);
  return stack;
}

export function stockPot(radius = POT_RADIUS, height = 0.24): Group {
  const pot = holder('stock-pot');
  fill(pot, 'tw-stock-pot', 1, Math.min(radius / POT_RADIUS, height / 0.24), 0);
  return pot;
}

// The handle points along +Y of the group.
export function fryingPan(radius = PAN_RADIUS): Group {
  const pan = holder('frying-pan');
  fill(pan, 'tw-frying-pan', 1, radius / PAN_RADIUS, 0);
  return pan;
}
