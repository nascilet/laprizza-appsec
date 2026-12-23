// The photos of the pizza studio (WEB08, cut out on a transparent background) used as textures in
// the kitchen: the 3D ingredients of the pizzas and the ingredients in the bins and tanks of the
// arm stations.

import { SRGBColorSpace, Texture, TextureLoader } from 'three';

const PHOTO_PATH = '/images/ingredients/';
let photoCache: Map<string, Texture> | null = null;
let photoLoader: TextureLoader | null = null;

export function photoTexture(photo: string): Texture {
  photoCache ??= new Map();
  let texture = photoCache.get(photo);
  if (!texture) {
    photoLoader ??= new TextureLoader();
    texture = photoLoader.load(`${PHOTO_PATH}${photo}.webp`);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 4;
    photoCache.set(photo, texture);
  }
  return texture;
}
