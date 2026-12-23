import { Box3, InstancedMesh, Matrix4, Mesh, Vector3 } from 'three';

import { flourSack, produceCrates, tomatoCrate } from './pizzeria-props';

const top = (mesh: Mesh) => new Box3().setFromObject(mesh).max.z;

describe('pizzeria props', () => {
  it('gives every tomato its green calyx and stem, sitting on its top', () => {
    const crate = tomatoCrate(2);
    crate.updateMatrixWorld(true);
    const tomatoes = crate.getObjectByName('tomatoes') as InstancedMesh;
    const calyxes = crate.getObjectByName('tomato-calyxes') as InstancedMesh;
    const stems = crate.getObjectByName('tomato-stems') as InstancedMesh;

    expect(tomatoes.count).toBeGreaterThan(10);
    expect(calyxes.count).toBe(tomatoes.count);
    expect(stems.count).toBe(tomatoes.count);
    expect(tomatoes.instanceColor).not.toBeNull();

    const tomato = new Matrix4();
    const calyx = new Matrix4();
    for (let index = 0; index < tomatoes.count; index++) {
      tomatoes.getMatrixAt(index, tomato);
      calyxes.getMatrixAt(index, calyx);
      const centre = new Vector3().setFromMatrixPosition(tomato);
      const scale = new Vector3().setFromMatrixScale(tomato);
      const crown = new Vector3().setFromMatrixPosition(calyx);
      // Above the centre, on the tomato's surface (within 3 mm).
      expect(crown.x).toBeCloseTo(centre.x, 6);
      expect(crown.y).toBeCloseTo(centre.y, 6);
      expect(Math.abs(crown.z - (centre.z + 0.038 * scale.z))).toBeLessThan(0.003);
    }
  });

  it('opens the flour sack on its heap of flour, with no tie floating above it', () => {
    const sack = flourSack(1);
    sack.updateMatrixWorld(true);
    const flour = sack.getObjectByName('flour') as Mesh;
    const whole = new Box3().setFromObject(sack);

    expect(flour).toBeDefined();
    // The flour is the top of the sack (only the rolled rim reaches as high),
    // and the sack keeps its full height.
    expect(whole.max.z - top(flour)).toBeLessThan(0.01);
    expect(whole.max.z).toBeGreaterThan(0.4);
    // Flatter front to back than across.
    const size = whole.getSize(new Vector3());
    expect(size.y).toBeLessThan(size.x);
  });

  it('lines up two big crates of onions and two of mushrooms, sturdier than the tomato crates, on the floor', () => {
    const row = produceCrates();
    row.updateMatrixWorld(true);
    const onions = row.getObjectsByProperty('name', 'onion-crate');
    const mushrooms = row.getObjectsByProperty('name', 'mushroom-crate');
    expect(onions).toHaveLength(2);
    expect(mushrooms).toHaveLength(2);

    const size = (object: Parameters<Box3['setFromObject']>[0]) => {
      object.updateMatrixWorld(true);
      return new Box3().setFromObject(object).getSize(new Vector3());
    };
    const tomato = size(tomatoCrate(1));
    for (const crate of [...onions, ...mushrooms]) {
      crate.rotation.z = 0;
      const box = size(crate);
      expect(box.x).toBeGreaterThan(tomato.x);
      expect(box.y).toBeGreaterThan(tomato.y);
      expect(box.z).toBeGreaterThan(tomato.z);
      expect((crate.children.find(child => child instanceof InstancedMesh) as InstancedMesh).count).toBeGreaterThan(10);
    }
    const whole = new Box3().setFromObject(row);
    expect(whole.min.z).toBeGreaterThanOrEqual(-1e-6);
    expect(whole.getSize(new Vector3()).x).toBeGreaterThan(4 * 0.6);
  });
});
