import type { KitchenEquipment } from '../models/kitchen-config.model';
import { computeAssemblyLineDimensions } from './assembly-line-layout';

function counter(id: string, x: number, width: number, overrides: Partial<KitchenEquipment> = {}): KitchenEquipment {
  return {
    id,
    name: id,
    type: 'counter',
    category: 'assembly-line',
    position: { x, y: -3.2, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    dimensions: { width, depth: 0.8, height: 0.9 },
    scale: { x: 1, y: 1, z: 1 },
    model: { type: 'procedural' },
    ...overrides,
  };
}

function config(): Parameters<typeof computeAssemblyLineDimensions>[0] {
  return {
    dimensions: { width: 12, depth: 8, height: 3 },
    equipment: [counter('c1', -3, 1.5), counter('c2', -1.5, 1.5), counter('c3', 0, 1.5)],
    assemblyLine: {
      direction: 'positive-x',
      mainCounterId: 'c1',
      flowEquipmentIds: ['c2', 'c3'],
    },
  };
}

describe('computeAssemblyLineDimensions', () => {
  it('covers the station span with a single counter and sizes the belt to that span', () => {
    const dimensions = computeAssemblyLineDimensions(config());

    expect(dimensions.counterLength).toBeCloseTo(4.64);
    expect(dimensions.conveyorLength).toBeCloseTo(3.72);
    expect(dimensions.conveyorWidth).toBeLessThan(dimensions.counterDepth);
  });

  it('uses the scale and dimensions of the main counter', () => {
    const layout = config();
    layout.equipment[0].dimensions.depth = 1.4;
    layout.equipment[0].scale = { x: 1, y: 1.1, z: 1.2 };
    layout.equipment[2].scale.z = 1.8;

    const dimensions = computeAssemblyLineDimensions(layout);

    expect(dimensions.counterHeight).toBeCloseTo(1.08);
    expect(dimensions.counterDepth).toBeCloseTo(1.54);
  });

  it('uses the scaled width of flow stations', () => {
    const layout = config();
    const normal = computeAssemblyLineDimensions(layout);
    layout.equipment[2].scale.x = 2;

    const scaled = computeAssemblyLineDimensions(layout);

    expect(scaled.counterLength - normal.counterLength).toBeCloseTo(0.75);
    expect(scaled.conveyorLength - normal.conveyorLength).toBeCloseTo(0.75);
  });

  it.each(['positive-x', 'negative-x'] as const)('reserves space for the oven and side walls (%s)', direction => {
    const layout = config();
    layout.assemblyLine.direction = direction;
    layout.equipment = [counter('c1', -5.5, 1), counter('c2', 0, 1), counter('c3', 5.5, 1)];

    const dimensions = computeAssemblyLineDimensions(layout);

    expect(dimensions.counterLength).toBeCloseTo(6.14);
    expect(dimensions.conveyorLength).toBeCloseTo(5.22);
  });

  it('gives the geometry a minimum length even for a short counter', () => {
    const layout = config();
    layout.assemblyLine.flowEquipmentIds = [];
    layout.equipment = [counter('c1', 0, 0.5)];

    const dimensions = computeAssemblyLineDimensions(layout);

    expect(dimensions.counterLength).toBeCloseTo(3.24);
    expect(dimensions.conveyorLength).toBeCloseTo(2.32);
  });

  it('ignores flow stations that do not exist', () => {
    const layout = config();
    const original = computeAssemblyLineDimensions(layout);
    layout.assemblyLine.flowEquipmentIds.push('missing');

    expect(computeAssemblyLineDimensions(layout)).toEqual(original);
  });

  it('rejects a configuration whose main counter does not exist', () => {
    const layout = config();
    layout.assemblyLine.mainCounterId = 'missing';

    expect(() => computeAssemblyLineDimensions(layout)).toThrow(/missing/);
  });
});
