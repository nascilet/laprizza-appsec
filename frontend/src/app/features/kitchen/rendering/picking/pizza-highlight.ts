import {
  Color,
  Group,
  Material,
  Mesh,
  Object3D,
} from 'three';

type EmissiveMaterial = Material & {
  emissive: Color;
};

interface OriginalMeshMaterials {
  mesh: Mesh;
  material: Material | Material[];
}

function hasEmissive(material: Material): material is EmissiveMaterial {
  return 'emissive' in material && material.emissive instanceof Color;
}

export class PizzaHighlight {
  private highlightedPizza: Group | null = null;

  private readonly originalMaterials: OriginalMeshMaterials[] = [];
  private readonly clonedMaterials = new Set<Material>();

  private readonly highlightColor = 0x9933ff;

  apply(pizza: Group): void {
    if (this.highlightedPizza === pizza) {
      return;
    }

    this.clear();
    this.highlightedPizza = pizza;

    // Avoid cloning the same shared material multiple times.
    const materialClones = new Map<Material, Material>();

    pizza.traverse((object: Object3D) => {
      if (!(object instanceof Mesh)) {
        return;
      }

      const originalMaterial = object.material;
      const materials = Array.isArray(originalMaterial)
        ? originalMaterial
        : [originalMaterial];

      let changed = false;

      const highlightedMaterials = materials.map((material) => {
        if (!hasEmissive(material)) {
          return material;
        }

        let clone = materialClones.get(material);

        if (!clone) {
          clone = material.clone();

          if (hasEmissive(clone)) {
            clone.emissive.setHex(this.highlightColor);
          }

          materialClones.set(material, clone);
          this.clonedMaterials.add(clone);
        }

        changed = true;
        return clone;
      });

      if (changed) {
        this.originalMaterials.push({
          mesh: object,
          material: originalMaterial,
        });

        object.material = Array.isArray(originalMaterial)
          ? highlightedMaterials
          : highlightedMaterials[0];
      }
    });
  }

  clear(): void {
    // Restore the original materials.
    for (const original of this.originalMaterials) {
      original.mesh.material = original.material;
    }

    // Release the temporary cloned materials.
    for (const material of this.clonedMaterials) {
      material.dispose();
    }

    this.originalMaterials.length = 0;
    this.clonedMaterials.clear();
    this.highlightedPizza = null;
  }
}
