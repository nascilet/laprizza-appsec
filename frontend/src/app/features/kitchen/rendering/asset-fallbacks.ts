import type { AssemblyLineMaterials, PbrMaterialDefinition } from '../models/kitchen-config.model';

export const FALLBACK_MODEL_PATH = '/models/assembly-line/';

// Bumped whenever the Blender scripts regenerate the models, so browsers do
// not keep an old copy of a .glb (one version for every model of the app).
export const MODEL_VERSION = 'blender-30';

export function versionedModel(url: string): string {
  return url.includes('?') ? url : `${url}?v=${MODEL_VERSION}`;
}

export const FALLBACK_ASSEMBLY_MATERIALS: AssemblyLineMaterials = {
  stainless: {
    colorMap: '/textures/stainless-brushed/metal_diff.jpg',
    roughnessMap: '/textures/stainless-brushed/metal_rough.jpg',
    normalMap: '/textures/stainless-brushed/metal_nor_gl.jpg',
    metalness: 0.93,
    roughness: 0.32,
  },
  darkMetal: {
    colorMap: '/textures/stainless-brushed/metal_diff.jpg',
    roughnessMap: '/textures/stainless-brushed/metal_rough.jpg',
    normalMap: '/textures/stainless-brushed/metal_nor_gl.jpg',
    metalness: 0.82,
    roughness: 0.48,
    color: 0x4b5359,
  },
  cabinet: {
    colorMap: '/textures/stainless-brushed/metal_diff.jpg',
    roughnessMap: '/textures/stainless-brushed/metal_rough.jpg',
    normalMap: '/textures/stainless-brushed/metal_nor_gl.jpg',
    metalness: 0.68,
    roughness: 0.55,
    color: 0x707880,
  },
  rubber: {
    colorMap: '/textures/assembly-line/rubber/rubber_diff.jpg',
    roughnessMap: '/textures/assembly-line/rubber/rubber_rough.jpg',
    normalMap: '/textures/assembly-line/rubber/rubber_nor.jpg',
    metalness: 0.02,
    roughness: 0.95,
    color: 0x2a3136,
  },
  brick: {
    colorMap: '/textures/assembly-line/brick/brick_diff.jpg',
    roughnessMap: '/textures/assembly-line/brick/brick_rough.jpg',
    normalMap: '/textures/assembly-line/brick/brick_nor.jpg',
    metalness: 0.05,
    roughness: 0.92,
    color: 0xffffff,
  },
  robotOrange: {
    colorMap: '/textures/assembly-line/robot-orange/orange_paint_diff.jpg',
    roughnessMap: '/textures/assembly-line/robot-orange/orange_paint_rough.jpg',
    normalMap: '/textures/assembly-line/robot-orange/orange_paint_nor.jpg',
    metalness: 0.48,
    roughness: 0.42,
    color: 0xe87828,
  },
};

export const FALLBACK_WALL_BRICK: PbrMaterialDefinition = {
  colorMap: '/textures/kitchen/red-brick/brick_diff.jpg',
  roughnessMap: '/textures/kitchen/red-brick/brick_rough.jpg',
  normalMap: '/textures/kitchen/red-brick/brick_nor_gl.jpg',
  metalness: 0.05,
  roughness: 0.92,
};

export const FALLBACK_WALL_PAINTED: PbrMaterialDefinition = {
  colorMap: '/textures/kitchen/painted-wall/painted_diff.jpg',
  roughnessMap: '/textures/kitchen/painted-wall/painted_rough.jpg',
  normalMap: '/textures/kitchen/painted-wall/painted_nor.jpg',
  metalness: 0.02,
  roughness: 0.88,
  color: 0xf0ebe3,
};

export const FALLBACK_FLOOR: PbrMaterialDefinition & { tileSize: number } = {
  colorMap: '/textures/kitchen/floor-tiles/floor_diff.jpg',
  roughnessMap: '/textures/kitchen/floor-tiles/floor_rough.jpg',
  normalMap: '/textures/kitchen/floor-tiles/floor_nor_gl.jpg',
  metalness: 0.05,
  roughness: 0.55,
  color: 0x8c8c8c,
  tileSize: 2,
};

export const FALLBACK_STAINLESS: PbrMaterialDefinition = {
  colorMap: '/textures/stainless-brushed/metal_diff.jpg',
  roughnessMap: '/textures/stainless-brushed/metal_rough.jpg',
  normalMap: '/textures/stainless-brushed/metal_nor_gl.jpg',
  metalness: 0.88,
  roughness: 0.48,
  color: 0xe4e6e8,
};

export const FALLBACK_SURFACE_DETAIL: PbrMaterialDefinition = {
  colorMap: '/textures/kitchen/painted-wall/painted_diff.jpg',
  roughnessMap: '/textures/kitchen/painted-wall/painted_rough.jpg',
  normalMap: '/textures/kitchen/painted-wall/painted_nor.jpg',
};

const warned = new Set<string>();

export function warnMissingAsset(field: string, fallback: string): void {
  if (warned.has(field)) {
    return;
  }
  warned.add(field);
  console.warn(
    `A configuração ativa não define "${field}". A usar o valor local "${fallback}".`
  );
}
