// VIS08: the kitchen props modelled in Blender (scripts/blender/ generate_kitchen_props.py): the
// rack of pots, the dish rack, the pizza boxes and the bottles of olive oil.

import { Group, Mesh, MeshStandardMaterial, type Material } from 'three';

import { noise01 } from '../../../../shared/math/numeric';
import { FALLBACK_STAINLESS, versionedModel } from '../asset-fallbacks';
import { createPbrMaterialFromDefinition } from '../assembly-line/assembly-pbr-materials';
import { loadGlb } from '../assembly-line/glb-loader';

export const POT_RACK_MODEL = versionedModel('/models/kitchen/pot-rack.glb');
export const DISH_RACK_MODEL = versionedModel('/models/kitchen/dish-rack.glb');
const OLIVE_OIL_MODEL = versionedModel('/models/kitchen/olive-oil.glb');
const PIZZA_BOX_MODEL = versionedModel('/models/kitchen/pizza-box.glb');
const PIZZA_BOX_HEIGHT = 0.042;

// The metals of the models, by material name: brushed, with a soft sheen.
// Satin, not mirrors (the room's reflections soften on them).
const METALS: Record<string, { color: number; roughness: number; metalness: number }> = {
  steel: { color: 0xc4c7cb, roughness: 0.64, metalness: 0.8 },
  copper: { color: 0xc58660, roughness: 0.6, metalness: 0.8 },
};

export async function brushMetals(model: Group): Promise<void> {
  const made = new Map<string, Promise<MeshStandardMaterial>>();
  const swaps: Array<{ mesh: Mesh; name: string }> = [];
  model.traverse(object => {
    if (object instanceof Mesh && !Array.isArray(object.material) && METALS[(object.material as Material).name]) {
      swaps.push({ mesh: object, name: (object.material as Material).name });
    }
  });
  for (const { mesh, name } of swaps) {
    if (!made.has(name)) {
      made.set(name, createPbrMaterialFromDefinition({ ...FALLBACK_STAINLESS, ...METALS[name] }, [1, 1]).then(material => {
        material.name = name;
        material.normalScale.set(0.35, 0.35);
        material.envMapIntensity = 0.45;
        return material;
      }));
    }
    const old = mesh.material as Material;
    mesh.material = await made.get(name)!;
    old.dispose();
  }
}

// Loads a prop model at `scale` (1: its real size) into `holder`.
export function loadProp(holder: Group, url: string, scale = 1): void {
  loadGlb(url, { width: 1, height: 1, depth: 1, scale })
    .then(async model => {
      holder.add(model);
      await brushMetals(model).catch(() => undefined);
    })
    .catch(() => undefined);
}

// Stacks of pizza boxes: the model is loaded once and each box is a copy
// (sharing its geometry and print), a little out of line as real stacks are.
export function loadPizzaBoxes(stacks: Array<{ holder: Group; count: number }>): void {
  if (stacks.length === 0) {
    return;
  }
  loadGlb(PIZZA_BOX_MODEL, { width: 1, height: 1, depth: 1, scale: 1 })
    .then(box => {
      stacks.forEach(({ holder, count }, stack) => {
        for (let index = 0; index < count; index++) {
          const copy = box.clone();
          const jitter = noise01((stack + 1) * 12.9898 + index * 78.233) - 0.5;
          copy.position.set(jitter * 0.012, jitter * 0.008, index * (PIZZA_BOX_HEIGHT + 0.0005));
          copy.rotation.z = jitter * 0.04;
          holder.add(copy);
        }
      });
    })
    .catch(() => undefined);
}

// The bottle of olive oil is loaded once: every bottle is a copy of it
// (sharing its geometry and label).
let oliveOil: Promise<Group> | null = null;
export function loadOliveOil(holder: Group): void {
  oliveOil ??= loadGlb(OLIVE_OIL_MODEL, { width: 1, height: 1, depth: 1, scale: 1 });
  oliveOil
    .then(model => holder.add(model.clone()))
    .catch(() => {
      oliveOil = null;
    });
}
