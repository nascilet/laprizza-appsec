import {
  Color,
  Mesh,
  MeshStandardMaterial,
  Object3D,
} from 'three';

import type { PbrMaterialDefinition } from '../../models/kitchen-config.model';
import { createPbrMaterialFromDefinition } from '../assembly-line/assembly-pbr-materials';
import { FALLBACK_STAINLESS, FALLBACK_SURFACE_DETAIL, warnMissingAsset } from '../asset-fallbacks';

export const BRUSHED_STAINLESS = FALLBACK_STAINLESS;
export const SURFACE_DETAIL = FALLBACK_SURFACE_DETAIL;

export async function loadBrushedStainless(
  definition?: Partial<PbrMaterialDefinition>
): Promise<MeshStandardMaterial> {
  if (!definition) {
    warnMissingAsset('environment.stainless', FALLBACK_STAINLESS.colorMap);
  }
  const material = await createPbrMaterialFromDefinition({
    ...BRUSHED_STAINLESS,
    ...definition,
  });
  material.envMapIntensity = 1.0;
  material.normalScale.set(0.3, 0.3);
  return material;
}

export function loadSurfaceDetail(
  definition?: PbrMaterialDefinition
): Promise<MeshStandardMaterial> {
  if (!definition) {
    warnMissingAsset('environment.surfaceDetail', FALLBACK_SURFACE_DETAIL.colorMap);
  }
  return createPbrMaterialFromDefinition(definition ?? SURFACE_DETAIL);
}

function luminance(color: Color): number {
  return 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
}

function isEmissive(material: MeshStandardMaterial): boolean {
  return material.emissiveIntensity > 0.3 && material.emissive.getHex() !== 0;
}

export function applyBrushedStainless(root: Object3D, stainless: MeshStandardMaterial): void {
  root.traverse((object) => {
    if (!(object instanceof Mesh)) {
      return;
    }

    const materials = Array.isArray(object.material) ? object.material : [object.material];

    const updated = materials.map((material) => {
      if (
        !(material instanceof MeshStandardMaterial) ||
        material.transparent ||
        material.metalness < 0.6 ||
        isEmissive(material)
      ) {
        return material;
      }

      if (luminance(material.color) > 0.25) {
        return stainless;
      }

      material.metalness = Math.max(material.metalness, 0.85);
      material.roughness = Math.min(material.roughness, 0.38);
      return material;
    });

    object.material = updated.length === 1 ? updated[0] : updated;
  });
}

export function applySurfaceDetail(
  root: Object3D,
  stainless: MeshStandardMaterial,
  detail: MeshStandardMaterial
): void {
  const done = new Set<MeshStandardMaterial>();

  root.traverse((object) => {
    if (!(object instanceof Mesh)) {
      return;
    }

    const materials = Array.isArray(object.material) ? object.material : [object.material];

    for (const material of materials) {
      if (
        !(material instanceof MeshStandardMaterial) ||
        done.has(material) ||
        material.map ||
        material.transparent ||
        isEmissive(material)
      ) {
        continue;
      }

      const source = material.metalness >= 0.6 ? stainless : detail;
      material.map = source.map;
      material.roughnessMap = source.roughnessMap;
      material.normalMap = source.normalMap;
      material.normalScale.set(0.35, 0.35);
      material.needsUpdate = true;
      done.add(material);
    }
  });
}
