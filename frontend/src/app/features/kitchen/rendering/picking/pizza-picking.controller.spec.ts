import {
  BoxGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
} from 'three';

import { PizzaHighlight } from './pizza-highlight';
import { PizzaPickingController } from './pizza-picking.controller';

describe('PizzaPickingController', () => {
  let camera: PerspectiveCamera;
  let canvas: HTMLCanvasElement;
  let highlight: PizzaHighlight;
  let controller: PizzaPickingController | null;
  let pizza: Group;
  let mesh: Mesh;
  let material: MeshStandardMaterial;

  const createdPizzas: Group[] = [];

  beforeEach(() => {
    camera = new PerspectiveCamera(50, 1, 0.1, 1000);
    camera.position.set(0, 0, 5);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    canvas = document.createElement('canvas');

    Object.defineProperty(canvas, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        left: 0,
        top: 0,
        width: 100,
        height: 100,
        right: 100,
        bottom: 100,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }),
    });

    highlight = new PizzaHighlight();
    controller = null;

    createdPizzas.length = 0;

    pizza = createPizza();

    mesh = pizza.children[0].children[0] as Mesh;
    material = mesh.material as MeshStandardMaterial;
  });

  afterEach(() => {
    controller?.dispose();
    controller = null;

    highlight.clear();

    for (const createdPizza of createdPizzas) {
      createdPizza.traverse((object) => {
        if (object instanceof Mesh) {
          object.geometry.dispose();

          const materials = Array.isArray(object.material)
            ? object.material
            : [object.material];

          materials.forEach((currentMaterial) => {
            currentMaterial.dispose();
          });
        }
      });
    }

    createdPizzas.length = 0;
  });

  function createPizza(): Group {
    const pizzaGroup = new Group();
    pizzaGroup.userData['isPizza'] = true;

    const nestedGroup = new Group();

    const pizzaMaterial = new MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x222222,
    });

    const pizzaMesh = new Mesh(
      new BoxGeometry(1, 1, 1),
      pizzaMaterial,
    );

    nestedGroup.add(pizzaMesh);
    pizzaGroup.add(nestedGroup);

    createdPizzas.push(pizzaGroup);

    return pizzaGroup;
  }

  function createController(pizzas: Group[] = [pizza]): void {
    controller = new PizzaPickingController(
      camera,
      canvas,
      pizzas,
      highlight,
    );
  }

  function movePointer(clientX: number, clientY: number): void {
    const event = new MouseEvent('pointermove', {
      clientX,
      clientY,
    });

    canvas.dispatchEvent(event);
  }

  function leaveCanvas(): void {
    canvas.dispatchEvent(new Event('pointerleave'));
  }

  it('should highlight a pizza when the pointer is over it', () => {
    createController();

    movePointer(50, 50);

    const highlightedMaterial =
      mesh.material as MeshStandardMaterial;

    expect(highlightedMaterial).not.toBe(material);
    expect(highlightedMaterial.emissive.getHex()).toBe(0x9933ff);
  });

  it('should clear the highlight when the pointer leaves the canvas', () => {
    createController();

    movePointer(50, 50);

    expect(mesh.material).not.toBe(material);

    leaveCanvas();

    expect(mesh.material).toBe(material);
  });

  it('should clear the highlight when the pointer is not over a pizza', () => {
    createController();

    movePointer(50, 50);

    expect(mesh.material).not.toBe(material);

    movePointer(0, 0);

    expect(mesh.material).toBe(material);
  });

  it('should identify the pizza root when a nested mesh is intersected', () => {
    createController();

    movePointer(50, 50);

    expect(mesh.material).not.toBe(material);

    expect(
      (mesh.material as MeshStandardMaterial).emissive.getHex(),
    ).toBe(0x9933ff);
  });

  it('should highlight the new pizza when the pointer moves between pizzas', () => {
    const secondPizza = createPizza();

    secondPizza.position.x = 1;
    pizza.position.x = -1;

    const secondMesh = secondPizza.children[0].children[0] as Mesh;
    const secondMaterial = secondMesh.material as MeshStandardMaterial;

    createController([pizza, secondPizza]);

    movePointer(30, 50);

    expect(mesh.material).not.toBe(material);
    expect(secondMesh.material).toBe(secondMaterial);

    movePointer(70, 50);

    expect(mesh.material).toBe(material);
    expect(secondMesh.material).not.toBe(secondMaterial);
  });

  it('should use canvas coordinates when calculating the pointer position', () => {
    Object.defineProperty(canvas, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        left: 100,
        top: 200,
        width: 100,
        height: 100,
        right: 200,
        bottom: 300,
        x: 100,
        y: 200,
        toJSON: () => ({}),
      }),
    });

    createController();

    movePointer(150, 250);

    expect(mesh.material).not.toBe(material);
  });

  it('should not perform picking when the canvas has zero dimensions', () => {
    Object.defineProperty(canvas, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        left: 0,
        top: 0,
        width: 0,
        height: 0,
        right: 0,
        bottom: 0,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }),
    });

    createController();

    movePointer(50, 50);

    expect(mesh.material).toBe(material);
  });

  it('should clear the highlight when disposed', () => {
    createController();

    movePointer(50, 50);

    expect(mesh.material).not.toBe(material);

    controller?.dispose();
    controller = null;

    expect(mesh.material).toBe(material);
  });

  it('should remove event listeners when disposed', () => {
    createController();

    controller?.dispose();
    controller = null;

    movePointer(50, 50);

    expect(mesh.material).toBe(material);
  });

  it('should allow dispose to be called multiple times', () => {
    createController();

    expect(() => {
      controller?.dispose();
      controller?.dispose();
    }).not.toThrow();

    expect(mesh.material).toBe(material);
  });

  describe('VIS08: pizzas that come and go with the playback', () => {
    it('picks pizzas added after the controller was created', () => {
      const live: Group[] = [];
      controller = new PizzaPickingController(camera, canvas, () => live, highlight);

      movePointer(50, 50);
      expect(mesh.material).toBe(material);

      live.push(pizza);
      movePointer(50, 50);
      expect(mesh.material).not.toBe(material);
    });

    it('ignores pizzas in a hidden group', () => {
      const parent = new Group();
      parent.add(pizza);
      parent.visible = false;
      createController();

      movePointer(50, 50);
      expect(mesh.material).toBe(material);
    });

    it('drops the highlight of a pizza that leaves the scene', () => {
      createController();
      movePointer(50, 50);
      expect(mesh.material).not.toBe(material);

      controller!.release(pizza);
      expect(mesh.material).toBe(material);
    });
  });

  describe('VIS11 hover notifications', () => {
    it('reports the pizza under the pointer and where the pointer is, following it while over the pizza', () => {
      const onHover = vi.fn();
      controller = new PizzaPickingController(camera, canvas, [pizza], highlight, onHover);

      movePointer(50, 50);
      expect(onHover).toHaveBeenLastCalledWith(pizza, { x: 50, y: 50, width: 100, height: 100 });

      movePointer(52, 49);
      expect(onHover).toHaveBeenLastCalledWith(pizza, { x: 52, y: 49, width: 100, height: 100 });
    });

    it('reports no pizza once, when the pointer leaves the pizza or the canvas', () => {
      const onHover = vi.fn();
      controller = new PizzaPickingController(camera, canvas, [pizza], highlight, onHover);

      movePointer(50, 50);
      movePointer(2, 2);
      expect(onHover).toHaveBeenLastCalledWith(null, null);
      const calls = onHover.mock.calls.length;
      movePointer(3, 3);
      expect(onHover.mock.calls.length).toBe(calls);

      movePointer(50, 50);
      leaveCanvas();
      expect(onHover).toHaveBeenLastCalledWith(null, null);
    });

    it('picks again under a still pointer when the pizzas move', () => {
      const onHover = vi.fn();
      controller = new PizzaPickingController(camera, canvas, [pizza], highlight, onHover);

      movePointer(50, 50);
      expect(onHover).toHaveBeenLastCalledWith(pizza, expect.anything());

      // The pizza moves away along the line; the pointer stays.
      pizza.position.set(10, 0, 0);
      controller.refresh();
      expect(onHover).toHaveBeenLastCalledWith(null, null);
      expect(mesh.material).toBe(material);

      // Without a pointer over the canvas there is nothing to pick.
      leaveCanvas();
      pizza.position.set(0, 0, 0);
      onHover.mockClear();
      controller.refresh();
      expect(onHover).not.toHaveBeenCalled();
    });
  });

  it('picks a pizza only by what it shows, not by its hidden layers', () => {
    // A hidden layer far wider than the pizza (as the melted cheese before baking).
    const hidden = new Mesh(new BoxGeometry(6, 6, 0.1), new MeshStandardMaterial({ emissive: 0x111111 }));
    hidden.position.z = 0.6;
    hidden.visible = false;
    pizza.add(hidden);
    createController();

    // Beside the pizza, over the hidden layer only: nothing.
    movePointer(90, 50);
    expect(mesh.material).toBe(material);

    // Over the pizza itself.
    movePointer(50, 50);
    expect(mesh.material).not.toBe(material);
    hidden.geometry.dispose();
    (hidden.material as MeshStandardMaterial).dispose();
  });
});
