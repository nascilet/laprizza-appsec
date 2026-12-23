
import type { KitchenWallMaterials } from '../../models/kitchen-config.model';
import { createPbrMaterialFromDefinition } from '../assembly-line/assembly-pbr-materials';
import type { MeshStandardMaterial } from 'three';
import {
  FALLBACK_WALL_BRICK,
  FALLBACK_WALL_PAINTED,
  warnMissingAsset,
} from '../asset-fallbacks';

export interface KitchenWallPalette {
  brick: MeshStandardMaterial;
  painted: MeshStandardMaterial;
}

export const DEFAULT_KITCHEN_WALL_MATERIALS: KitchenWallMaterials = {
  brick: FALLBACK_WALL_BRICK,
  painted: FALLBACK_WALL_PAINTED,
};

function mergeWallDefinitions(
  definitions?: Partial<KitchenWallMaterials>
): KitchenWallMaterials {
  if (!definitions?.brick) {
    warnMissingAsset('environment.walls.brick', FALLBACK_WALL_BRICK.colorMap);
  }
  if (!definitions?.painted) {
    warnMissingAsset('environment.walls.painted', FALLBACK_WALL_PAINTED.colorMap);
  }
  return {
    brick: {
      ...DEFAULT_KITCHEN_WALL_MATERIALS.brick,
      ...definitions?.brick,
    },
    painted: {
      ...DEFAULT_KITCHEN_WALL_MATERIALS.painted,
      ...definitions?.painted,
    },
  };
}

export async function loadKitchenWallPalette(
  definitions?: Partial<KitchenWallMaterials>
): Promise<KitchenWallPalette> {
  const resolved = mergeWallDefinitions(definitions);

  const [brick, painted] = await Promise.all([
    createPbrMaterialFromDefinition(resolved.brick),
    createPbrMaterialFromDefinition(resolved.painted),
  ]);

  return { brick, painted };
}