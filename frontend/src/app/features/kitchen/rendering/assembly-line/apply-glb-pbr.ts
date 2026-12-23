
import {
  Color,
  Mesh,
  MeshStandardMaterial,
  Object3D,
} from 'three';

import type { AssemblyPbrPalette } from './assembly-pbr-materials';

const SOURCE_METAL = 0xa7b0b6;
const SOURCE_DARK = 0x292d32;
const SOURCE_ORANGE = 0xe77828;
const SOURCE_BRICK = 0xa75c42;
const SOURCE_DOUGH = 0xe5c28c;

function colorNear(a: Color, hex: number, tolerance = 0.12): boolean {
  const target = new Color(hex);

  return (
    Math.abs(a.r - target.r) < tolerance &&
    Math.abs(a.g - target.g) < tolerance &&
    Math.abs(a.b - target.b) < tolerance
  );
}

function replaceMaterial(
  material: MeshStandardMaterial,
  palette: AssemblyPbrPalette
): MeshStandardMaterial {
  if (material.name.startsWith('keep_')) {
    return material;
  }

  if (material.emissiveIntensity > 0.35) {
    return material.clone();
  }

  if (colorNear(material.color, SOURCE_ORANGE)) {
    return palette.robotOrange.clone();
  }

  if (colorNear(material.color, SOURCE_BRICK)) {
    return palette.brick.clone();
  }

  if (colorNear(material.color, SOURCE_DARK)) {
    return palette.darkMetal.clone();
  }

  if (colorNear(material.color, SOURCE_DOUGH)) {
    const dough = material.clone();
    dough.roughness = 0.94;
    dough.metalness = 0.02;
    return dough;
  }

  if (colorNear(material.color, SOURCE_METAL)) {
    return palette.stainless.clone();
  }

  return palette.stainless.clone();
}

export function applyGlbPbrMaterials(
  root: Object3D,
  palette: AssemblyPbrPalette
): void {
  root.traverse((object) => {
    if (!(object instanceof Mesh)) {
      return;
    }

    const materials = Array.isArray(object.material)
      ? object.material
      : [object.material];

    const updated = materials.map((material) => {
      if (!(material instanceof MeshStandardMaterial)) {
        return material;
      }

      return replaceMaterial(material, palette);
    });

    object.material =
      updated.length === 1 ? updated[0] : updated;
  });
}