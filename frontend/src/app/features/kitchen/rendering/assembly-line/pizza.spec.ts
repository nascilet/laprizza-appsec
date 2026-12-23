import { Box3, InstancedMesh, Mesh, MeshStandardMaterial } from 'three';

import { createPizza, disposePizzas, PizzaModel, pizzaRadiusFor, PIZZA_RADIUS } from './pizza';
import { queuePizza } from '../../testing/plan-fixtures';

function model(doughUnits = 2): PizzaModel {
  const pizza = queuePizza('ORD-000101-01', doughUnits);
  return new PizzaModel({ key: pizza.workItemId, doughUnits, components: pizza.components });
}

const named = (pizza: PizzaModel, prefix: string) =>
  pizza.group.children.filter(child => child.name.startsWith(prefix));

describe('VIS08 3D pizza', () => {
  it('is built from the ordered components: dough, sauce, cheese and each topping', () => {
    const pizza = model();

    expect(pizza.group.userData['isPizza']).toBe(true);
    expect(named(pizza, 'pizza-dough')).toHaveLength(1);
    expect(named(pizza, 'pizza-sauce-sauce')).toHaveLength(1);
    expect(named(pizza, 'pizza-cheese-cheese')).toHaveLength(1);
    expect(named(pizza, 'pizza-topping-basil')).toHaveLength(1);
    expect(named(pizza, 'pizza-topping-')).toHaveLength(1);
    expect(pizza.componentIndices.sort()).toEqual([0, 1, 2, 3]);
  });

  it('is larger for sizes with more dough units', () => {
    expect(model(1).radius).toBeLessThan(model(2).radius);
    expect(model(2).radius).toBe(PIZZA_RADIUS);
    expect(model(3).radius).toBeGreaterThan(PIZZA_RADIUS);
    expect(pizzaRadiusFor(9)).toBe(pizzaRadiusFor(4));
  });

  it('shows each ingredient only as it is deposited, piece by piece', () => {
    const pizza = model();
    const basil = named(pizza, 'pizza-topping-basil')[0] as InstancedMesh;
    const sauce = named(pizza, 'pizza-sauce-sauce')[0] as Mesh;

    expect(basil.visible).toBe(false);
    expect(sauce.visible).toBe(false);

    pizza.setDeposit(3, 0.5);
    expect(basil.visible).toBe(true);
    expect(basil.count).toBe(2);

    pizza.setAllDeposited();
    expect(basil.count).toBe(4);
    expect(sauce.visible).toBe(true);
  });

  it('uses the photos of the pizza studio as textures for the dough, the sauce and each topping piece', () => {
    const pizza = model();
    const doughPhoto = pizza.group.getObjectByName('pizza-dough-photo') as Mesh;
    const sauce = named(pizza, 'pizza-sauce-sauce')[0] as Mesh;
    const basil = named(pizza, 'pizza-topping-basil')[0] as InstancedMesh;
    const mapOf = (mesh: Mesh) => (mesh.material as MeshStandardMaterial).map;

    expect(mapOf(doughPhoto)).toBeTruthy();
    expect(mapOf(sauce)).toBeTruthy();
    expect(mapOf(basil)).toBeTruthy();
    // The same photo is loaded once and shared by every pizza.
    expect(mapOf(named(model(), 'pizza-topping-basil')[0] as InstancedMesh)).toBe(mapOf(basil));
    // The arm puts one piece at a time: as many dabs as pieces.
    expect(pizza.pieceCount(3)).toBe(4);
    expect(pizza.pieceCount(1)).toBe(0);
  });

  it('browns as it bakes and shows char spots near the end', () => {
    const pizza = model();
    pizza.setAllDeposited();
    const dough = named(pizza, 'pizza-dough')[0].children[0] as Mesh;
    const raw = (dough.material as MeshStandardMaterial).color.clone();

    pizza.setBake(1);
    const baked = (dough.material as MeshStandardMaterial).color;
    expect(baked.equals(raw)).toBe(false);
    expect(named(pizza, 'pizza-char-spots')[0].visible).toBe(true);
  });

  it('releases only its own materials, so other pizzas keep working', () => {
    const first = model();
    const second = model();
    const materials = new Set<MeshStandardMaterial>();
    first.group.traverse(object => {
      if (object instanceof Mesh) materials.add(object.material as MeshStandardMaterial);
    });
    const disposed = vi.fn();
    materials.forEach(material => material.addEventListener('dispose', disposed));
    const otherDisposed = vi.fn();
    ((named(second, 'pizza-dough')[0].children[0] as Mesh).material as MeshStandardMaterial).addEventListener('dispose', otherDisposed);

    disposePizzas(first.group);

    expect(disposed).toHaveBeenCalledTimes(materials.size);
    expect(otherDisposed).not.toHaveBeenCalled();
  });

  it('keeps the idle showcase pizzas of VIS03 at their stages', () => {
    const crust = createPizza(0);
    const full = createPizza(3, { baked: true });
    const visibleToppings = (group: ReturnType<typeof createPizza>) =>
      group.children.filter(child => child.name.startsWith('pizza-topping-') && child.visible).length;

    expect(visibleToppings(crust)).toBe(0);
    expect(visibleToppings(full)).toBeGreaterThan(0);
    expect(crust.name).toBe('pizza-stage-0');
  });

  it('comes out of the oven with its sauce on the dough and its cheese melted on top, never hidden', () => {
    const pizza = model();
    pizza.setAllDeposited();
    pizza.setBake(1);
    pizza.group.updateMatrixWorld(true);
    const top = (name: string) => new Box3().setFromObject(pizza.group.getObjectByName(name)!);
    const doughDisc = pizza.group.getObjectByName('pizza-dough')!.children[0];
    const doughTop = new Box3().setFromObject(doughDisc).max.z;
    const sauce = top('pizza-sauce-sauce');
    expect(sauce.max.z).toBeGreaterThan(doughTop);
    const melt = pizza.group.getObjectsByProperty('name', 'pizza-melted-cheese-cheese')[0] as InstancedMesh;
    expect(melt.visible).toBe(true);
    expect(melt.count).toBeGreaterThan(10);
    const cheese = new Box3().setFromObject(melt);
    expect(cheese.min.z).toBeGreaterThan(sauce.max.z - 0.0005);
    const shreds = pizza.group.getObjectByName('pizza-cheese-cheese-pieces')!;
    expect(new Box3().setFromObject(shreds).min.z).toBeGreaterThan(sauce.max.z - 0.0005);
    // Toasted: dark spots on the rim and golden blisters on the cheese.
    expect(pizza.group.getObjectByName('pizza-char-spots')!.visible).toBe(true);
    expect(pizza.group.getObjectByName('pizza-cheese-blisters')!.visible).toBe(true);
  });

  it('lays buffalo mozzarella in round slices that melt into round pools', () => {
    const pizza = new PizzaModel({ key: 'bufalina', doughUnits: 2, components: [
      { id: 'dough', name: 'Massa tradicional', typeCode: 'BASE_DOUGH' },
      { id: 'sauce', name: 'Molho de tomate', typeCode: 'BASE_SAUCE' },
      { id: 'buffalo', name: 'Mozzarella de búfala', typeCode: 'CHEESE' },
    ] });
    expect(pizza.pieceCount(2)).toBeGreaterThanOrEqual(6);
    expect(pizza.pieceCount(2)).toBeLessThanOrEqual(14);
    pizza.setAllDeposited();
    const slices = pizza.group.getObjectByName('pizza-cheese-buffalo-pieces') as InstancedMesh;
    expect(slices.count).toBe(pizza.pieceCount(2));
    expect(pizza.group.getObjectByName('pizza-melted-cheese-buffalo')!.visible).toBe(false);
    pizza.setBake(1);
    const pools = pizza.group.getObjectByName('pizza-melted-cheese-buffalo') as InstancedMesh;
    expect(pools.visible).toBe(true);
    expect(pools.count).toBe(slices.count);
  });
});
