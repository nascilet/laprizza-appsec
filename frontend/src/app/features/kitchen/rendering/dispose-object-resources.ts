import { BufferGeometry, Material, Mesh, Object3D, Texture } from 'three';

export function disposeObjectResources(root: Object3D, additionalMaterials: Iterable<Material> = []): void {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set(additionalMaterials);

  root.traverse(object => {
    if (object instanceof Mesh) {
      geometries.add(object.geometry);
      const meshMaterials = Array.isArray(object.material) ? object.material : [object.material];
      meshMaterials.forEach(material => materials.add(material));
    }
  });

  disposeMaterials(materials);
  geometries.forEach(geometry => geometry.dispose());
}

export function disposeMaterials(materials: Iterable<Material>): void {
  const textures = new Set<Texture>();

  for (const material of materials) {
    Object.values(material).forEach(value => {
      if (value instanceof Texture) {
        textures.add(value);
      }
    });
    material.dispose();
  }
  textures.forEach(texture => texture.dispose());
}
