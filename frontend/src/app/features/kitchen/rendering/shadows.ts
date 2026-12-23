import { Mesh, type Object3D } from 'three';

// Every mesh under `root` casts and receives shadows.
export function enableShadows(root: Object3D): void {
  root.traverse(object => {
    if (object instanceof Mesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });
}
