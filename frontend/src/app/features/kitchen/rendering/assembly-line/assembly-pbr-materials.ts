
import {
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  TextureLoader,
} from 'three';

import type {
  AssemblyLineMaterials,
  PbrMaterialDefinition,
} from '../../models/kitchen-config.model';
import { FALLBACK_ASSEMBLY_MATERIALS, warnMissingAsset } from '../asset-fallbacks';

export interface AssemblyPbrPalette {
  stainless: MeshStandardMaterial;
  darkMetal: MeshStandardMaterial;
  cabinet: MeshStandardMaterial;
  rubber: MeshStandardMaterial;
  brick: MeshStandardMaterial;
  robotOrange: MeshStandardMaterial;
  roller: MeshStandardMaterial;
}

export const DEFAULT_ASSEMBLY_LINE_MATERIALS = FALLBACK_ASSEMBLY_MATERIALS;

const textureLoader = new TextureLoader();
// Each image is downloaded and decoded once: every material gets its own
// clone (its own repeat), and clones share the image, uploaded to the GPU
// once.
const images = new Map<string, Promise<Texture>>();

function loadImage(url: string): Promise<Texture> {
  let image = images.get(url);
  if (!image) {
    image = textureLoader.loadAsync(url);
    images.set(url, image);
    image.catch(() => images.delete(url));
  }
  return image;
}

async function loadTexture(
  url: string,
  repeat: [number, number],
  isColor: boolean
): Promise<Texture> {
  const texture = (await loadImage(url)).clone();

  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(repeat[0], repeat[1]);

  if (isColor) {
    texture.colorSpace = SRGBColorSpace;
  }

  return texture;
}

export async function createPbrMaterialFromDefinition(
  definition: PbrMaterialDefinition,
  repeat: [number, number] = [1, 1]
): Promise<MeshStandardMaterial> {
  const [colorMap, roughnessMap, normalMap] = await Promise.all([
    loadTexture(definition.colorMap, repeat, true),
    definition.roughnessMap
      ? loadTexture(definition.roughnessMap, repeat, false)
      : Promise.resolve(null),
    definition.normalMap
      ? loadTexture(definition.normalMap, repeat, false)
      : Promise.resolve(null),
  ]);

  const material = new MeshStandardMaterial({
    map: colorMap,
    roughnessMap: roughnessMap ?? undefined,
    normalMap: normalMap ?? undefined,
    metalness: definition.metalness ?? 0.5,
    roughness: definition.roughness ?? 1,
  });

  if (definition.color !== undefined) {
    material.color.setHex(definition.color);
  }

  return material;
}

function cloneTextureWithRepeat(
  original: Texture | null | undefined,
  repeatU: number,
  repeatV: number
): Texture | null | undefined {
  if (!original) {
    return original;
  }

  const texture = original.clone();
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(
    Math.max(0.25, repeatU),
    Math.max(0.25, repeatV)
  );

  return texture;
}

export function cloneWithTiling(
  source: MeshStandardMaterial,
  repeatU: number,
  repeatV: number
): MeshStandardMaterial {
  const material = source.clone();

  const map = cloneTextureWithRepeat(material.map, repeatU, repeatV);
  const roughnessMap = cloneTextureWithRepeat(
    material.roughnessMap,
    repeatU,
    repeatV
  );
  const normalMap = cloneTextureWithRepeat(
    material.normalMap,
    repeatU,
    repeatV
  );
  const metalnessMap = cloneTextureWithRepeat(
    material.metalnessMap,
    repeatU,
    repeatV
  );
  const aoMap = cloneTextureWithRepeat(material.aoMap, repeatU, repeatV);

  if (map) {
    material.map = map;
  }

  if (roughnessMap) {
    material.roughnessMap = roughnessMap;
  }

  if (normalMap) {
    material.normalMap = normalMap;
  }

  if (metalnessMap) {
    material.metalnessMap = metalnessMap;
  }

  if (aoMap) {
    material.aoMap = aoMap;
  }

  return material;
}

function mergeDefinitions(
  definitions?: Partial<AssemblyLineMaterials>
): AssemblyLineMaterials {
  const keys = Object.keys(
    DEFAULT_ASSEMBLY_LINE_MATERIALS
  ) as (keyof AssemblyLineMaterials)[];

  return keys.reduce((accumulator, key) => {
    if (!definitions?.[key]) {
      warnMissingAsset(
        `assemblyLine.materials.${key}`,
        DEFAULT_ASSEMBLY_LINE_MATERIALS[key].colorMap
      );
    }
    accumulator[key] = {
      ...DEFAULT_ASSEMBLY_LINE_MATERIALS[key],
      ...definitions?.[key],
    };
    return accumulator;
  }, {} as AssemblyLineMaterials);
}

export async function loadAssemblyPbrPalette(
  definitions?: Partial<AssemblyLineMaterials>
): Promise<AssemblyPbrPalette> {
  const resolved = mergeDefinitions(definitions);

  const [
    stainless,
    darkMetal,
    cabinet,
    rubber,
    brick,
    robotOrange,
  ] = await Promise.all([
    createPbrMaterialFromDefinition(resolved.stainless),
    createPbrMaterialFromDefinition(resolved.darkMetal),
    createPbrMaterialFromDefinition(resolved.cabinet),
    createPbrMaterialFromDefinition(resolved.rubber),
    createPbrMaterialFromDefinition(resolved.brick),
    createPbrMaterialFromDefinition(resolved.robotOrange),
  ]);

  return {
    stainless,
    darkMetal,
    cabinet,
    rubber,
    brick,
    robotOrange,
    roller: darkMetal.clone(),
  };
}