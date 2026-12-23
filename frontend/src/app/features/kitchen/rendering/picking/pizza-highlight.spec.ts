
import {
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
} from 'three';

import { PizzaHighlight } from './pizza-highlight';

describe('PizzaHighlight', () => {
  let highlight: PizzaHighlight;
  let pizza: Group;
  let mesh: Mesh;
  let material: MeshStandardMaterial;

  beforeEach(() => {
    highlight = new PizzaHighlight();

    pizza = new Group();

    material = new MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x222222,
    });

    mesh = new Mesh(new BoxGeometry(), material);
    pizza.add(mesh);
  });

  afterEach(() => {
    highlight.clear();
  });

  it('should apply the highlight color to the pizza materials', () => {
    highlight.apply(pizza);

    const highlightedMaterial =
      mesh.material as MeshStandardMaterial;

    expect(highlightedMaterial).not.toBe(material);
    expect(highlightedMaterial.emissive.getHex()).toBe(0x9933ff);
  });

  it('should restore the original materials when cleared', () => {
    highlight.apply(pizza);

    highlight.clear();

    expect(mesh.material).toBe(material);
    expect(material.emissive.getHex()).toBe(0x222222);
  });

  it('should not modify materials shared with other pizzas', () => {
    const otherPizza = new Group();
    const otherMesh = new Mesh(new BoxGeometry(), material);

    otherPizza.add(otherMesh);

    highlight.apply(pizza);

    const highlightedMaterial =
      mesh.material as MeshStandardMaterial;

    expect(highlightedMaterial).not.toBe(material);

    // The other pizza must keep the original shared material.
    expect(otherMesh.material).toBe(material);
    expect(material.emissive.getHex()).toBe(0x222222);
  });

  it('should not modify materials without emissive property', () => {
    const basicMaterial = new MeshBasicMaterial({
      color: 0xffffff,
    });

    const basicMesh = new Mesh(new BoxGeometry(), basicMaterial);
    const basicPizza = new Group();

    basicPizza.add(basicMesh);

    highlight.apply(basicPizza);

    expect(basicMesh.material).toBe(basicMaterial);
  });

  it('should support meshes with multiple materials', () => {
    const material1 = new MeshStandardMaterial({
      emissive: 0x111111,
    });

    const material2 = new MeshStandardMaterial({
      emissive: 0x222222,
    });

    const materials = [material1, material2];

    const multiMaterialMesh = new Mesh(
      new BoxGeometry(),
      materials,
    );

    const multiMaterialPizza = new Group();
    multiMaterialPizza.add(multiMaterialMesh);

    highlight.apply(multiMaterialPizza);

    const highlightedMaterials =
      multiMaterialMesh.material as MeshStandardMaterial[];

    expect(highlightedMaterials.length).toBe(2);
    expect(highlightedMaterials[0]).not.toBe(material1);
    expect(highlightedMaterials[1]).not.toBe(material2);

    expect(highlightedMaterials[0].emissive.getHex()).toBe(0x9933ff);
    expect(highlightedMaterials[1].emissive.getHex()).toBe(0x9933ff);

    highlight.clear();

    expect(multiMaterialMesh.material).toBe(materials);
  });

  it('should not create new clones when applied repeatedly to the same pizza', () => {
    highlight.apply(pizza);

    const firstHighlightedMaterial = mesh.material;

    highlight.apply(pizza);

    expect(mesh.material).toBe(firstHighlightedMaterial);
  });

  it('should restore the previous pizza when another pizza is highlighted', () => {
    const secondPizza = new Group();
    const secondMaterial = new MeshStandardMaterial({
      emissive: 0x444444,
    });
    const secondMesh = new Mesh(
      new BoxGeometry(),
      secondMaterial,
    );

    secondPizza.add(secondMesh);

    highlight.apply(pizza);

    const firstHighlightedMaterial = mesh.material;

    highlight.apply(secondPizza);

    expect(mesh.material).toBe(material);
    expect(secondMesh.material).not.toBe(secondMaterial);
    expect(secondMesh.material).not.toBe(firstHighlightedMaterial);
  });

  it('should dispose cloned materials when cleared', () => {
    highlight.apply(pizza);

    const highlightedMaterial =
      mesh.material as MeshStandardMaterial;

    let disposeCalls = 0;
    const originalDispose = highlightedMaterial.dispose.bind(
      highlightedMaterial,
    );

    highlightedMaterial.dispose = () => {
      disposeCalls++;
      originalDispose();
    };

    highlight.clear();

    expect(disposeCalls).toBe(1);
    expect(mesh.material).toBe(material);
  });

  it('should allow clear to be called multiple times', () => {
    highlight.apply(pizza);

    expect(() => {
      highlight.clear();
      highlight.clear();
    }).not.toThrow();

    expect(mesh.material).toBe(material);
  });
});
