import { BufferAttribute, Group, PointLight, Vector3 } from 'three';

import { OvenFire } from './oven-fire';

describe('VIS08 oven fire', () => {
  let oven: Group;
  let anchor: Group;
  let light: PointLight;
  let fire: OvenFire;

  const heights = () => {
    const position = fire.beds[0].points.geometry.getAttribute('position') as BufferAttribute;
    return Array.from({ length: position.count }, (_, index) => position.getZ(index));
  };

  beforeEach(() => {
    oven = new Group();
    anchor = new Group();
    anchor.name = 'oven-fire';
    anchor.position.set(0.3, 0.5, 1.1);
    oven.add(anchor);
    light = new PointLight(0xff1204, 20);
    oven.add(light);
    fire = new OvenFire([anchor], new Vector3(0, 0, 1), light);
  });

  afterEach(() => fire.dispose());

  it('burns as particles at the fire node of the oven model', () => {
    expect(fire.beds[0].points.parent).toBe(anchor);
    expect(fire.beds[0].points.geometry.getAttribute('position').count).toBeGreaterThan(20);
  });

  it('moves the flames with the time, and burns higher when the oven has pizzas', () => {
    fire.update(1, 0);
    const idle = heights();
    fire.update(1.4, 0);
    expect(heights()).not.toEqual(idle);

    fire.update(1, 1);
    const full = heights();
    expect(Math.max(...full)).toBeGreaterThan(Math.max(...idle));
  });

  it('flickers around the intensity chosen in the lighting controls and keeps a new choice', () => {
    const seen = [0.3, 0.9, 1.7, 2.2].map(t => {
      fire.update(t, 0);
      return light.intensity;
    });
    seen.forEach(value => expect(value).toBeGreaterThan(20 * 0.7));
    seen.forEach(value => expect(value).toBeLessThan(20 * 1.3));
    expect(new Set(seen).size).toBeGreaterThan(1);

    light.intensity = 40;
    fire.update(3, 0);
    expect(light.intensity).toBeGreaterThan(40 * 0.7);
  });

  it('removes the particles and gives the light back its intensity on dispose', () => {
    fire.update(0.5, 1);
    fire.dispose();
    expect(fire.beds[0].points.parent).toBeNull();
    expect(light.intensity).toBe(20);
  });

  it('grows and shrinks the flames with the fire light, and puts them out with it', () => {
    fire.update(1, 0);
    const normal = Math.max(...heights());

    light.intensity = 37;
    fire.update(1, 0);
    expect(Math.max(...heights())).toBeGreaterThan(normal * 1.5);

    light.intensity = 5;
    fire.update(1, 0);
    expect(Math.max(...heights())).toBeLessThan(normal);

    light.visible = false;
    fire.update(1, 0);
    expect(fire.beds[0].points.visible).toBe(false);
  });

  it('burns a pile at each fire node, both under the one fire light', () => {
    fire.dispose();
    const facing = new Group();
    facing.name = 'oven-fire-2';
    facing.position.set(-0.3, -0.5, 1.1);
    oven.add(facing);
    fire = new OvenFire([anchor, facing], new Vector3(0, 0, 1), light);
    fire.update(1.4, 1);

    expect(fire.beds.map(bed => bed.points.parent)).toEqual([anchor, facing]);
    expect(fire.beds.every(bed => bed.points.visible && bed.smoke.points.visible)).toBe(true);
    light.visible = false;
    fire.update(1.6, 1);
    expect(fire.beds.every(bed => !bed.points.visible)).toBe(true);
  });

  it('lets the fire light out by each open mouth, aimed out of the oven, following the controls', () => {
    fire.dispose();
    const mouths = [new Vector3(1.2, 0.5, 1.1), new Vector3(0.3, -0.6, 1.1)];
    fire = new OvenFire([anchor], new Vector3(0, 0, 1), light, mouths);
    expect(fire.mouthLights).toHaveLength(2);

    fire.update(2, 0);
    const [first] = fire.mouthLights;
    first.updateMatrixWorld(true);
    first.target.updateMatrixWorld(true);
    const from = first.getWorldPosition(new Vector3());
    const to = first.target.getWorldPosition(new Vector3());
    // Out of the first mouth (+x), and a little down.
    expect(to.x - from.x).toBeGreaterThan(1);
    expect(to.z).toBeLessThan(from.z);
    expect(first.castShadow).toBe(false);
    expect(first.intensity).toBeGreaterThan(0);
    expect(first.color.equals(light.color)).toBe(true);

    light.visible = false;
    fire.update(2.2, 0);
    expect(fire.mouthLights.every(spot => !spot.visible)).toBe(true);

    fire.dispose();
    expect(first.parent).toBeNull();
  });
});
