import { MeshStandardMaterial, Texture } from 'three';
import { describe, expect, it } from 'vitest';

import { slideBelt } from './belt-surface';

describe('slideBelt', () => {
  it('moves the colour, relief and roughness of the belt together, along it', () => {
    const material = new MeshStandardMaterial({ map: new Texture(), normalMap: new Texture(), roughnessMap: new Texture() });

    slideBelt(material, 0.25);

    for (const map of [material.map!, material.normalMap!, material.roughnessMap!]) {
      expect(map.offset.x).toBeCloseTo(-0.25);
      expect(map.offset.y).toBe(0);
    }
  });

  it('moves a texture used by two maps only once', () => {
    const shared = new Texture();
    const material = new MeshStandardMaterial({ map: shared, roughnessMap: shared });

    slideBelt(material, 0.25);

    expect(shared.offset.x).toBeCloseTo(-0.25);
  });
});
