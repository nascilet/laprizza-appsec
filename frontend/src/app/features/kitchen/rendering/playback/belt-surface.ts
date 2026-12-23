import type { MeshStandardMaterial } from 'three';

// Slides the surface of a belt along it by `uv` (texture units, at the
// colour map's repeat). Every map moves: on dark rubber the colour barely
// changes, and what the eye follows is the relief and the roughness.
export function slideBelt(material: MeshStandardMaterial, uv: number): void {
  const maps = new Set([material.map, material.normalMap, material.roughnessMap, material.metalnessMap, material.aoMap]);
  for (const map of maps) {
    if (map) {
      map.offset.x = (map.offset.x - uv) % 1;
    }
  }
}
