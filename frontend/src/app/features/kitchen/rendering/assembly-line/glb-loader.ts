
import { Box3, Group, Vector3 } from 'three';

import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { disposeObjectResources } from '../dispose-object-resources';
import { enableShadows } from '../shadows';

// One loader for every model of the kitchen.
const loader = new GLTFLoader();

// The raw scene of a .glb (Y-up, as exported).
export async function loadGltfScene(url: string): Promise<Group> {
  return (await loader.loadAsync(url)).scene;
}

export interface ModelOptions {
  width: number;
  height: number;
  depth: number;
  // A fixed scale (1: the model is in real metres) instead of fitting it in
  // the box above.
  scale?: number;
}

export async function loadGlb(
  url: string,
  options: ModelOptions
): Promise<Group> {
  const model = await loadGltfScene(url);

  const orientation = new Group();
  // Rotate Y-up glTF assets into the Z-up scene.
  orientation.rotation.x = Math.PI / 2;
  orientation.add(model);

  orientation.updateMatrixWorld(true);

  const bounds = new Box3().setFromObject(orientation);
  const size = bounds.getSize(new Vector3());

  if (size.x <= 0 || size.y <= 0 || size.z <= 0) {
    disposeObjectResources(orientation);
    throw new Error(`Invalid GLB dimensions: ${url}`);
  }

  const scale = options.scale ?? Math.min(
    options.width / size.x,
    options.depth / size.y,
    options.height / size.z
  );

  orientation.scale.multiplyScalar(scale);
  orientation.updateMatrixWorld(true);

  const scaledBounds = new Box3().setFromObject(orientation);
  const centre = scaledBounds.getCenter(new Vector3());

  orientation.position.x -= centre.x;
  orientation.position.y -= centre.y;
  orientation.position.z -= scaledBounds.min.z;

  enableShadows(orientation);

  const container = new Group();
  container.name = url.split('/').pop() ?? 'glb-model';
  container.add(orientation);

  return container;
}
